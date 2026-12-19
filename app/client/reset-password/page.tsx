"use client"
import { useEffect, useRef, useState } from 'react'
import { createClient, SupabaseClient } from '@supabase/supabase-js'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useTheme } from 'next-themes'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ArrowLeft, Eye, EyeOff, Loader2, Lock, Moon, Sun } from '@/components/ui/icons'

export default function ResetClientPassword() {
  const router = useRouter()
  const { resolvedTheme, setTheme } = useTheme()
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [showPasswords, setShowPasswords] = useState(false)
  const saving = useRef(false)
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
  async function savePassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!auth || saving.current) return
    if (password !== confirmation) {
      setMessage('The passwords don’t match. Enter the same password in both fields.')
      return
    }
    saving.current = true
    setBusy(true)
    setMessage('')
    try {
      const { error } = await auth.auth.updateUser({ password })
      if (error) throw error
      await auth.auth.signOut({ scope: 'local' })
      router.replace('/client/login')
    } catch {
      setMessage('Unable to save the password. Try again, or ask your project team for a fresh link.')
    } finally {
      saving.current = false
      setBusy(false)
    }
  }

  return (
    <main className="relative isolate flex min-h-[100svh] flex-col bg-[#f5f6f4] text-foreground dark:bg-[#0a100f]">
      <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden" aria-hidden="true">
        <div style={{ backgroundImage: 'url("/netgain-landscape.webp")' }}
          className="absolute bottom-0 left-1/2 h-[clamp(210px,30vw,48vh)] w-full min-w-[700px] -translate-x-1/2 bg-no-repeat bg-[length:100%_100%] max-sm:left-0 max-sm:h-[245px] max-sm:translate-x-0 dark:brightness-[.36] dark:hue-rotate-[66deg] dark:saturate-50" />
      </div>

      <header className="mx-auto grid w-full max-w-screen-2xl grid-cols-[1fr_auto_1fr] items-center px-4 py-4 sm:px-10 sm:py-7">
        <Button type="button" variant="ghost" size="icon" aria-label="Switch theme"
          onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}>
          <Sun className="hidden dark:block" /><Moon className="dark:hidden" />
        </Button>
        <div className="flex items-center gap-2 text-lg font-semibold tracking-tight">
          <img src="/logo.png" alt="" className="size-8 rounded-lg object-contain" />Netgain Studio
        </div>
      </header>

      <div className="flex flex-1 items-center justify-center px-4 pb-20 pt-5">
        <section aria-labelledby="reset-title"
          className="portal-enter w-full max-w-[418px] overflow-hidden rounded-[24px] bg-card text-card-foreground shadow-[0_12px_48px_#172e2110,0_2px_8px_#172e2108] ring-1 ring-foreground/5">
          <form className="space-y-5 p-6 sm:p-8" onSubmit={savePassword} aria-busy={checking || busy}>
            <div>
              <span className="mb-4 inline-flex size-10 items-center justify-center rounded-xl bg-orchid-soft text-orchid">
                <Lock className="size-5" aria-hidden="true" />
              </span>
              <h1 id="reset-title" className="text-2xl font-semibold tracking-tight">Set your password</h1>
              <p className="mt-1 text-sm text-muted-foreground">Choose a new password for your Netgain client portal.</p>
            </div>

            {checking && <p role="status" className="flex items-center gap-2 rounded-lg border bg-muted/50 p-3 text-sm">
              <Loader2 aria-hidden="true" className="size-4 shrink-0 motion-safe:animate-spin" />Checking your link…
            </p>}
            {message && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm font-medium">{message}</p>}

            {auth && (
              <>
                <div className="space-y-2">
                  <Label htmlFor="password">New password</Label>
                  <div className="relative">
                    <Input id="password" name="password" type={showPasswords ? 'text' : 'password'} autoComplete="new-password"
                      minLength={12} required value={password} onChange={event => setPassword(event.target.value)}
                      aria-describedby="password-help" className="h-11 rounded-xl pr-12" />
                    <Button type="button" variant="ghost" size="icon" className="absolute right-0 top-0 size-11 text-muted-foreground"
                      aria-controls="password confirm-password" aria-label={showPasswords ? 'Hide passwords' : 'Show passwords'}
                      onClick={() => setShowPasswords(value => !value)}>
                      {showPasswords ? <EyeOff /> : <Eye />}
                    </Button>
                  </div>
                  <p id="password-help" className="text-xs text-muted-foreground">Use at least 12 characters.</p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="confirm-password">Confirm new password</Label>
                  <Input id="confirm-password" name="confirm-password" type={showPasswords ? 'text' : 'password'} autoComplete="new-password"
                    minLength={12} required value={confirmation} onChange={event => setConfirmation(event.target.value)}
                    className="h-11 rounded-xl" />
                </div>
                <Button type="submit" disabled={busy} className="h-11 w-full rounded-xl">
                  {busy ? <><Loader2 className="motion-safe:animate-spin" />Saving…</> : 'Save password'}
                </Button>
              </>
            )}
          </form>
          <div className="border-t bg-muted/40 px-5 py-4 text-center">
            <Link className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg px-2 text-sm font-medium hover:underline"
              href="/client/login"><ArrowLeft aria-hidden="true" className="size-4" />Back to client sign in</Link>
          </div>
        </section>
      </div>
    </main>
  )
}
