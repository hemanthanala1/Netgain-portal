"use client"
import { useEffect, useRef, useState } from 'react'
import { createClient, SupabaseClient } from '@supabase/supabase-js'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

export default function ResetClientPassword() {
  const router = useRouter()
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [checking, setChecking] = useState(true)
  const [auth, setAuth] = useState<SupabaseClient | null>(null)
  const linkHash = useRef<string | null>(null)
  useEffect(() => {
    let cancelled = false
    if (linkHash.current === null) linkHash.current = window.location.hash.slice(1)
    const hash = new URLSearchParams(linkHash.current)
    const accessToken = hash.get('access_token')
    const refreshToken = hash.get('refresh_token')
    // Remove credentials and provider errors from the address bar.
    window.history.replaceState(null, '', window.location.pathname)
    const invalid = 'This setup link has expired, was already used, or is invalid. Ask your project team to generate a new link from CRM.'
    if (hash.has('error') || !accessToken || !refreshToken) {
      setMessage(invalid); setChecking(false); return
    }
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
    const normalizedUrl = url.startsWith('http') ? url : `https://${url}.supabase.co`
    // A reset link must never change the password of an existing staff session.
    const client = createClient(normalizedUrl, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '', {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    })
    void client.auth.setSession({ access_token: accessToken, refresh_token: refreshToken }).then(({ error }) => {
      if (cancelled) return
      if (error) setMessage(invalid)
      else setAuth(client)
      setChecking(false)
    }).catch(() => { if (!cancelled) { setMessage(invalid); setChecking(false) } })
    return () => { cancelled = true }
  }, [])
  return <main className="min-h-screen flex items-center justify-center p-6"><form className="w-full max-w-sm space-y-4" onSubmit={async event => {
    event.preventDefault()
    if (!auth) return
    setBusy(true); setMessage('')
    try {
      const { error } = await auth.auth.updateUser({ password })
      if (error) throw error
      await auth.auth.signOut({ scope: 'local' })
      router.replace('/client/login')
    } catch { setMessage('Unable to save the password. Try again, or request a fresh setup link if it has expired.') }
    finally { setBusy(false) }
  }}><h1 className="text-xl font-semibold">Set your client portal password</h1>
    {checking && <p role="status">Checking your setup link…</p>}
    {message && <p role="alert">{message}</p>}
    {auth && <><label htmlFor="password">New password</label><Input id="password" type="password" autoComplete="new-password" minLength={12} required value={password} onChange={event => setPassword(event.target.value)} /><p className="text-sm">Use at least 12 characters.</p><Button disabled={busy} type="submit">{busy ? 'Saving…' : 'Save password'}</Button></>}
    <Link className="block text-sm underline" href="/client/login">Return to client login</Link>
  </form></main>
}
