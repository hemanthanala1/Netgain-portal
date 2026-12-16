'use client'
import { useState, useEffect } from 'react'
import { LoginForm } from '@/components/layout/login-form'
import { useToast } from '@/hooks/use-toast'
import { openPortalDashboard, setClientPortalHint } from '@/lib/portal-login-navigation'

export default function ClientLoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const { toast } = useToast()

  // Clear any existing session when landing on login page
  useEffect(() => {
    setClientPortalHint(null)
  }, [])

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    if (loading) return
    if (!email.trim() || !password.trim()) {
      toast({ title: 'Input Required', description: 'Please enter both email and password.', variant: 'destructive' })
      return
    }

    setLoading(true)
    try {
      const response = await fetch('/api/client/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      })

      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.error || 'Login failed')
      }

      // Save session
      if (!data.session) throw new Error('Sign-in did not create a session. Please try again.')
      setClientPortalHint(data.session)
      toast({ title: 'Welcome Back!', description: `Logged in successfully as ${data.session.name}.` })
      openPortalDashboard('client')
    } catch (err: any) {
      console.error(err)
      toast({ title: 'Login Failed', description: err.message || 'Incorrect email or password.', variant: 'destructive' })
      setLoading(false)
    }
  }

  return (
    <LoginForm client onSubmit={handleLogin} loading={loading}
      email={email} setEmail={setEmail} password={password} setPassword={setPassword} />
  )
}
