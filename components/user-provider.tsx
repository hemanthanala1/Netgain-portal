'use client'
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
      // Fetch profiles and team_members in parallel
      const [
        { data: profileData, error: profileError },
        { data: teamData }
      ] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', authId).maybeSingle(),
        supabase.from('team_members').select('*').eq('email', email).maybeSingle()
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

      // Fetch custom role permissions
      const { data: roleInfo } = await supabase
        .from('custom_roles')
        .select('permissions')
        .eq('name', userRole)
        .maybeSingle()

      const permissions = roleInfo?.permissions || []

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
      if (localSession?.access_token) {
        syncAccessTokenCookie(localSession.access_token, localSession.expires_in)
        const cachedProfile = getCachedData<UserProfile>('user_profile')
        if (cachedProfile && cachedProfile.id === localSession.user?.id) {
          setUser(cachedProfile)
          setLoading(false)
        }
      }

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
    } catch (err) {
      console.error('Error loading user session:', err)
      setUser(null)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    refreshUser()

    if (isSupabaseConfigured()) {
      const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
        if (session?.access_token) {
          syncAccessTokenCookie(session.access_token, session.expires_in)
        }
        if (event === 'SIGNED_IN' || event === 'USER_UPDATED') {
          refreshUser()
        } else if (event === 'SIGNED_OUT') {
          syncAccessTokenCookie(null)
          invalidateCache('user_profile')
          setUser(null)
          setLoading(false)
        }
      })

      return () => {
        subscription.unsubscribe()
      }
    }
  }, [])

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
