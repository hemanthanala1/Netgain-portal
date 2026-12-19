'use client'

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import Link from 'next/link'
import { useTheme } from 'next-themes'
import { ArrowLeft, Eye, EyeOff, Loader2, Lock, Moon, Sun } from '@/components/ui/icons'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { createRecoveryAuth, exchangeRecoveryCode, makeRecoveryRedirect, recoveryIsEnabled, recoveryPasswordError, recoveryPaths, type RecoveryPortal } from '@/lib/portal-recovery'

function RecoveryLayout({ portal, title, description, children }: {portal: RecoveryPortal, title: string, description: string, children: ReactNode}) {
  const { resolvedTheme, setTheme } = useTheme()
  const { login } = recoveryPaths(portal)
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
        <section aria-labelledby="recovery-title" className="portal-enter w-full max-w-[418px] overflow-hidden rounded-[24px] bg-card text-card-foreground shadow-[0_12px_48px_#172e2110,0_2px_8px_#172e2108] ring-1 ring-foreground/5">
          <div className="space-y-5 p-6 sm:p-8">
            <div>
              <span className="mb-4 inline-flex size-10 items-center justify-center rounded-xl bg-orchid-soft text-orchid"><Lock aria-hidden="true" className="size-5" /></span>
              <h1 id="recovery-title" className="text-2xl font-semibold tracking-tight">{title}</h1>
              <p className="mt-1 text-sm text-muted-foreground">{description}</p>
            </div>
            {children}
          </div>
          <div className="border-t bg-muted/40 px-5 py-4 text-center">
            <Link href={login} className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg px-2 text-sm font-medium hover:underline">
              <ArrowLeft aria-hidden="true" className="size-4" />Back to {portal === 'client' ? 'client' : 'team'} sign in
            </Link>
          </div>
        </section>
      </div>
    </main>
  )
}

const neutralConfirmation = 'If this address is eligible, you’ll receive a password reset email. Check your inbox and spam folder. Open the newest link in this same browser.'
const offline = 'Self-service recovery is unavailable here. Contact your Netgain team for help.'
const invalidLink = 'This link is invalid, expired, or was opened in a different browser. Request a new link and open it in the same browser.'

export function RequestPasswordRecovery({ portal }: {portal: RecoveryPortal}) {
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [notice, setNotice] = useState('')
  const active = useRef(false)
  const lastRequest = useRef(0)

  async function requestLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (active.current || Date.now() - lastRequest.current < 60_000) return
    const redirectTo = makeRecoveryRedirect(portal, window.location.origin)
    if (!redirectTo) { setNotice(offline); return }
    active.current = true
    lastRequest.current = Date.now()
    setBusy(true)
    setNotice('')
    try {
      const auth = createRecoveryAuth(portal)
      const { error } = await auth.auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo })
      if (error && (error.status === 0 || (error.status ?? 0) >= 500)) {
        setNotice('The reset service is temporarily unavailable. Please try again shortly.')
      } else setSent(true)
    } catch {
      setNotice('Could not request a link. Enable browser storage and try again.')
    } finally {
      active.current = false
      setBusy(false)
    }
  }

  return <RecoveryLayout portal={portal} title="Reset your password"
    description={`Enter the email you use to sign in to the ${portal === 'client' ? 'client portal' : 'team workspace'}.`}>
    {sent ? <p role="status" className="rounded-lg border bg-muted/50 p-3 text-sm leading-relaxed">{neutralConfirmation}</p>
      : <form onSubmit={requestLink} className="space-y-4" aria-busy={busy}>
        {notice && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">{notice}</p>}
        <div className="space-y-2">
          <Label htmlFor="recovery-email">Email address</Label>
          <Input id="recovery-email" name="email" type="email" autoComplete="email" maxLength={254} required
            value={email} onChange={event => setEmail(event.target.value)} className="h-11 rounded-xl" />
        </div>
        <Button type="submit" disabled={busy} className="h-11 w-full rounded-xl">
          {busy ? <><Loader2 className="motion-safe:animate-spin" />Requesting…</> : 'Send reset link'}
        </Button>
      </form>}
  </RecoveryLayout>
}

type RecoveryAuth = ReturnType<typeof createRecoveryAuth>

export function FinishPasswordRecovery({ portal }: {portal: RecoveryPortal}) {
  const [auth, setAuth] = useState<RecoveryAuth | null>(null)
  const [checking, setChecking] = useState(true)
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [visible, setVisible] = useState(false)
  const [busy, setBusy] = useState(false)
  const [complete, setComplete] = useState(false)
  const [notice, setNotice] = useState('')
  const saveInProgress = useRef(false)
  const linkCheck = useRef<Promise<RecoveryAuth | null> | null>(null)

  useEffect(() => {
    let active = true
    linkCheck.current ??= (async () => {
      const params = new URLSearchParams(window.location.search)
      const code = params.get('code')
      window.history.replaceState(null, '', window.location.pathname)
      if (!code || params.has('error') || !recoveryIsEnabled(window.location.origin)) return null
      const client = createRecoveryAuth(portal)
      return await exchangeRecoveryCode(client, code) ? client : null
    })().catch(() => null)
    void linkCheck.current.then(client => {
      if (!active) return
      setAuth(client)
      if (!client) setNotice(invalidLink)
      setChecking(false)
    })
    return () => { active = false }
  }, [portal])

  async function savePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!auth || saveInProgress.current) return
    const validation = recoveryPasswordError(password, confirmation)
    if (validation) { setNotice(validation); return }
    saveInProgress.current = true
    setBusy(true)
    setNotice('')
    try {
      const { error } = await auth.auth.updateUser({ password })
      if (error) {
        setNotice(error.code === 'same_password' ? 'Choose a password different from your current one.' : 'Could not save your password. Try a different password, or request a fresh link.')
        return
      }
      setPassword('')
      setConfirmation('')
      setAuth(null)
      setComplete(true)
      await auth.auth.signOut({ scope: 'local' }).catch(() => {})
    } catch {
      setNotice('Could not save your password right now. Try again.')
    } finally {
      saveInProgress.current = false
      setBusy(false)
    }
  }

  return <RecoveryLayout portal={portal} title="Set a new password"
    description={`Choose a new password for your Netgain ${portal === 'client' ? 'client' : 'team'} account.`}>
    {checking && <p role="status" className="flex items-center gap-2 text-sm"><Loader2 aria-hidden="true" className="size-4 motion-safe:animate-spin" />Checking your link…</p>}
    {notice && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">{notice}</p>}
    {complete && <p role="status" className="rounded-lg border border-orchid/20 bg-orchid-soft p-3 text-sm">Password updated. You can now sign in with your new password.</p>}
    {!checking && !complete && <Link href={recoveryPaths(portal).request} className="inline-block text-sm font-semibold text-orchid underline">Request a new link</Link>}
    {auth && <form onSubmit={savePassword} className="space-y-4" aria-busy={busy}>
      <div className="space-y-2">
        <Label htmlFor="new-password">New password</Label>
        <div className="relative">
          <Input id="new-password" type={visible ? 'text' : 'password'} autoComplete="new-password" minLength={12} required
            aria-describedby="password-rules" value={password} onChange={event => setPassword(event.target.value)} className="h-11 rounded-xl pr-12" />
          <Button type="button" variant="ghost" size="icon" aria-controls="new-password confirm-password"
            aria-label={visible ? 'Hide passwords' : 'Show passwords'} className="absolute right-0 top-0 size-11"
            onClick={() => setVisible(value => !value)}>{visible ? <EyeOff /> : <Eye />}</Button>
        </div>
        <p id="password-rules" className="text-xs leading-relaxed text-muted-foreground">Use at least 12 characters, including an uppercase letter, a number, and a symbol.</p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="confirm-password">Confirm new password</Label>
        <Input id="confirm-password" type={visible ? 'text' : 'password'} autoComplete="new-password" minLength={12} required
          value={confirmation} onChange={event => setConfirmation(event.target.value)} className="h-11 rounded-xl" />
      </div>
      <Button type="submit" disabled={busy} className="h-11 w-full rounded-xl">
        {busy ? <><Loader2 className="motion-safe:animate-spin" />Saving…</> : 'Save new password'}
      </Button>
    </form>}
  </RecoveryLayout>
}
