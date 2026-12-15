'use client'
import { clearDocumentSession } from '@/lib/document-pdf-session'
import React, { createContext, useContext, useEffect, useState } from 'react'
import { supabase, isSupabaseConfigured } from '@/lib/supabase'
import { getCachedData, setCachedData, invalidateCache } from '@/lib/data-cache'

export interface UserProfile {
  id: string
  name: string
  email: string
  phone?: string
  role: string
  status: string
  joined: string
  projects: number
  avatar_url?: string
  settings?: any
  permissions: string[]
}

interface UserContextType {
  user: UserProfile | null
  loading: boolean
  refreshUser: () => Promise<void>
}

const UserContext = createContext<UserContextType | undefined>(undefined)

export function UserProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null)
  const [loading, setLoading] = useState(true)

  const syncAccessTokenCookie = (accessToken?: string | null, expiresIn?: number) => {
    if (typeof document === 'undefined') return
    if (accessToken) {
      document.cookie = `sb-access-token=${accessToken}; path=/; max-age=${expiresIn || 3600}; SameSite=Lax`
    } else {
      document.cookie = 'sb-access-token=; path=/; expires=Thu, 01 Jan 1970 00:00:00 UTC;'
    }
  }

  const fetchProfile = async (email: string, authId: string, authUserMetadata: any) => {
    try {
      // Fetch profiles, team_members, and custom_roles in a single parallel batch
      const [
        { data: profileData, error: profileError },
        { data: teamData },
        { data: rolesList }
      ] = await Promise.all([
        supabase.from('profiles').select('id, full_name, email, role, settings').eq('id', authId).maybeSingle(),
        supabase.from('team_members').select('name, role, phone, joined, projects, hourly_rate, permissions').eq('email', email).maybeSingle(),
        supabase.from('custom_roles').select('name, permissions')
      ])

      let userRole = 'Employee'
      let phone = ''
      let settings: any = {}
      let avatar_url = ''
      let name = email.split('@')[0]
      const teamDataMerged: any = teamData || null

      if (!profileError && profileData) {
        userRole = profileData.role || 'Employee'
        phone = authUserMetadata?.phone || profileData.settings?.phone || teamDataMerged?.phone || ''
        settings = profileData.settings || {}
        avatar_url = profileData.settings?.avatar_url || authUserMetadata?.avatar_url || ''
        name = profileData.full_name || name
      } else if (teamDataMerged) {
        userRole = teamDataMerged.role || 'Employee'
        phone = authUserMetadata?.phone || teamDataMerged.phone || ''
      } else {
        return null
      }

      const roleInfo = (rolesList || []).find((r: any) => r.name === userRole)
      const permissions = Array.isArray(teamDataMerged?.permissions)
        ? teamDataMerged.permissions
        : roleInfo?.permissions || []

      return {
        id: authId,
        name: teamDataMerged?.name || name,
        email,
        phone,
        role: userRole,
        status: 'active',
        joined: teamDataMerged?.joined || new Date().toISOString().slice(0, 10),
        projects: teamDataMerged?.projects || 0,
        settings,
        avatar_url,
        permissions
      } as UserProfile
    } catch (err) {
      console.error('Exception in fetchProfile:', err)
      return null
    }
  }

  const refreshUser = async () => {
    if (!isSupabaseConfigured()) {
      console.error('Supabase is not configured. Please set up your environment variables.')
      setUser(null)
      setLoading(false)
      return
    }

    try {
      // Fast path: check local session & hydrate cached user immediately
      const { data: { session: localSession } } = await supabase.auth.getSession()
      let hasCachedMatch = false
      if (localSession?.access_token) {
        syncAccessTokenCookie(localSession.access_token, localSession.expires_in)
        const cachedProfile = getCachedData<UserProfile>('user_profile')
        if (cachedProfile && cachedProfile.id === localSession.user?.id) {
          setUser(cachedProfile)
          setLoading(false)
          hasCachedMatch = true
        }
      }

      if (localSession?.user?.email && !hasCachedMatch) {
        // Cold login: fetch profile data immediately using localSession alongside auth verification
        const [profile, { data: { user: verifiedUser } }] = await Promise.all([
          fetchProfile(localSession.user.email, localSession.user.id, localSession.user.user_metadata),
          supabase.auth.getUser()
        ])
        if (verifiedUser?.email) {
          setUser(profile)
          if (profile) setCachedData('user_profile', profile)
          else invalidateCache('user_profile')
        } else {
          setUser(null)
          invalidateCache('user_profile')
          syncAccessTokenCookie(null)
        }
      } else {
        const { data: { user: authUser } } = await supabase.auth.getUser()
        if (authUser?.email) {
          const profile = await fetchProfile(authUser.email, authUser.id, authUser.user_metadata)
          setUser(profile)
          if (profile) setCachedData('user_profile', profile)
          else invalidateCache('user_profile')
        } else {
          setUser(null)
          invalidateCache('user_profile')
          syncAccessTokenCookie(null)
        }
      }
    } catch (err) {
      console.error('Error loading user session:', err)
      setUser(null)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    let refreshTimer: ReturnType<typeof setTimeout> | undefined
    queueMicrotask(() => {
      if (active) void refreshUser()
    })

    if (isSupabaseConfigured()) {
      const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
        if (event === 'SIGNED_OUT' || event === 'SIGNED_IN') clearDocumentSession()
        if (session?.access_token) {
          syncAccessTokenCookie(session.access_token, session.expires_in)
        }
        if (event === 'SIGNED_IN' || event === 'USER_UPDATED') {
          // Supabase dispatches auth listeners before releasing its auth lock.
          // Start the profile refresh in a later task to avoid re-entering it.
          clearTimeout(refreshTimer)
          refreshTimer = setTimeout(() => {
            if (active) void refreshUser()
          }, 0)
        } else if (event === 'SIGNED_OUT') {
          clearTimeout(refreshTimer)
          syncAccessTokenCookie(null)
          invalidateCache('user_profile')
          setUser(null)
          setLoading(false)
        }
      })

      return () => {
        active = false
        clearTimeout(refreshTimer)
        subscription.unsubscribe()
      }
    }
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!user?.email || !isSupabaseConfigured()) return

    const channel = supabase.channel(`member_permissions_${user.id}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'team_members',
        filter: `email=eq.${user.email}`
      }, () => {
        refreshUser()
      })
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'custom_roles'
      }, () => {
        refreshUser()
      })
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [user?.email, user?.id])

  return (
    <UserContext.Provider value={{ user, loading, refreshUser }}>
      {children}
    </UserContext.Provider>
  )
}

export function useUser() {
  const context = useContext(UserContext)
  if (context === undefined) {
    throw new Error('useUser must be used within a UserProvider')
  }
  return context
}
