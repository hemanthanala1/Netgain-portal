'use client'
import { useState } from 'react'
import { LoginForm } from '@/components/layout/login-form'
import { useToast } from '@/hooks/use-toast'
import { openPortalDashboard } from '@/lib/portal-login-navigation'

import { supabase, isSupabaseConfigured } from '@/lib/supabase'
import { logSystemActivity } from '@/lib/activity-helper'

export default function LoginPage() {
  const { toast } = useToast()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    if (loading) return
    if (!email || !password) { toast({ title: 'Please fill in all fields', variant: 'destructive' }); return }
    setLoading(true)

    if (isSupabaseConfigured()) {
      try {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) {
          void logSystemActivity(email || 'unknown', `Failed login attempt: ${error.message}`, 'auth')
          toast({ title: 'Login Failed', description: error.message, variant: 'destructive' })
          setLoading(false)
          return
        }
        if (!data.session) throw new Error('Sign-in did not create a session. Please try again.')
        void logSystemActivity(email, 'User logged in successfully', 'auth')
        // Set access cookies for middleware
        document.cookie = `sb-access-token=${data.session.access_token}; path=/; max-age=${data.session.expires_in}`
        document.cookie = `sb-refresh-token=${data.session.refresh_token}; path=/; max-age=${data.session.expires_in}`
        document.cookie = `nbos-session=active; path=/`
        toast({ title: 'Welcome back!', description: 'Logged in successfully.' })
        openPortalDashboard('staff')
        return
      } catch (err: any) {
        toast({ title: 'Auth Error', description: err.message || 'An error occurred during login', variant: 'destructive' })
      }
    } else {
      // Demo mode — bypass auth if Supabase not configured
      await new Promise(r => setTimeout(r, 800))
      document.cookie = 'nbos-session=demo; path=/'
      openPortalDashboard('staff')
      return
    }
    setLoading(false)
  }

  return (
    <LoginForm onSubmit={handleLogin} loading={loading}
      email={email} setEmail={setEmail} password={password} setPassword={setPassword} />
  )
}
