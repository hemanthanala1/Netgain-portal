'use client'

import { useEffect, useState, useRef } from 'react'
import Link from 'next/link'
import { recoveryIsEnabled, recoveryPaths } from '@/lib/portal-recovery'
import { useTheme } from 'next-themes'
import { Eye, EyeOff, Loader2, Moon, Sun, Mail } from '@/components/ui/icons'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

type LoginProps = {
  client?: boolean
  loading: boolean
  email: string
  password: string
  setEmail: (value: string) => void
  setPassword: (value: string) => void
  onSubmit: React.FormEventHandler<HTMLFormElement>
}

export function LoginForm({ client, loading, email, password, setEmail, setPassword, onSubmit }: LoginProps) {
  const { resolvedTheme, setTheme } = useTheme()
  const [showPassword, setShowPassword] = useState(false)
  const passwordInput = useRef<HTMLInputElement>(null)
  const [showRecovery, setShowRecovery] = useState(false)
  useEffect(() => {
    const enabled = recoveryIsEnabled(window.location.origin)
    queueMicrotask(() => setShowRecovery(enabled))
  }, [])

  // Changing the input type can reset the cursor while the user is typing.
  function togglePassword() {
    const input = passwordInput.current
    const start = input?.selectionStart
    const end = input?.selectionEnd
    setShowPassword(visible => !visible)
    if (input && start != null && end != null) {
      const restoreCursor = () => {
        input.removeEventListener('beforeinput', restoreCursor)
        if (input.value === password) input.setSelectionRange(start, end)
      }
      // The next keystroke can arrive before the browser paints the new input type.
      input.addEventListener('beforeinput', restoreCursor)
      requestAnimationFrame(restoreCursor)
    }
  }

  return (
    <main className="relative isolate flex min-h-[100svh] flex-col bg-[#f5f6f4] dark:bg-[#0a100f]">
      <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden" aria-hidden="true">
        <div style={{ backgroundImage: 'url("/netgain-landscape.webp")' }}
          className="absolute bottom-0 left-1/2 h-[clamp(210px,30vw,48vh)] w-full min-w-[700px] -translate-x-1/2 bg-no-repeat bg-[length:100%_100%] max-sm:h-[245px] max-sm:left-0 max-sm:translate-x-0 dark:brightness-[.36] dark:hue-rotate-[66deg] dark:saturate-50" />
      </div>
      <header className="mx-auto grid w-full max-w-screen-2xl grid-cols-[1fr_auto_1fr] items-center px-4 py-4 sm:px-10 sm:py-7">
        <Button type="button" variant="ghost" size="icon" aria-label="Switch theme"
          onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}>
          <Sun className="hidden dark:block" /><Moon className="dark:hidden" />
        </Button>
        <div className="flex items-center gap-2 text-lg font-semibold tracking-tight">
          <img src="/logo.png" alt="" className="size-8 rounded-lg object-contain" />Netgain Studio
        </div>
        <a href="mailto:mail.netgain@gmail.com" aria-label="Contact support"
          className="focus-ring flex min-h-10 items-center gap-2 justify-self-end rounded-lg px-2 text-sm hover:underline">
          <Mail size={17} /><span className="hidden sm:inline">Contact support</span>
        </a>
      </header>
      <div className="flex flex-1 items-center justify-center px-4 pb-20 pt-5">
        <section className="portal-enter w-full max-w-[418px] overflow-hidden rounded-[24px] bg-card shadow-[0_12px_48px_#172e2110,0_2px_8px_#172e2108] ring-1 ring-foreground/5">
          <form className="space-y-5 p-6 sm:p-8" onSubmit={onSubmit}>
            <div className="pb-1">
              <h1 className="text-2xl font-semibold tracking-tight">{client ? 'Client sign in' : 'Team sign in'}</h1>
              <p className="mt-1 text-sm text-muted-foreground">{client ? 'View your projects, documents and invoices.' : 'Welcome back to your Netgain workspace.'}</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="email">Email address</Label>
              <Input id="email" name="email" type="email" autoComplete="username" required
                placeholder={client ? 'you@company.com' : 'you@netgain.studio'}
                className="h-11 rounded-xl" value={email} onChange={e => setEmail(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    passwordInput.current?.focus()
                  }
                }} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <div className="relative">
                <Input id="password" name="password" ref={passwordInput} required
                  type={showPassword ? 'text' : 'password'} autoComplete="current-password"
                  className="h-11 rounded-xl pr-12 [&::-ms-reveal]:hidden"
                  value={password} onChange={e => setPassword(e.target.value)} />
                <Button type="button" variant="ghost" size="icon"
                  aria-label={showPassword ? 'Hide password' : 'Show password'} aria-controls="password"
                  className="absolute right-0 top-0 size-11 text-muted-foreground hover:bg-transparent hover:text-foreground"
                  onMouseDown={e => e.preventDefault()} onClick={togglePassword}>
                  {showPassword ? <EyeOff /> : <Eye />}
                </Button>
              </div>
            </div>
            {showRecovery && <div className="flex justify-end">
              <Link href={recoveryPaths(client ? 'client' : 'staff').request} className="text-sm font-medium text-orchid underline underline-offset-4">Forgot password?</Link>
            </div>}
            <Button type="submit" disabled={loading} className="h-11 w-full rounded-xl text-sm">
              {loading ? <><Loader2 className="animate-spin" />Signing in…</> : 'Sign in'}
            </Button>
          </form>
          <p className="border-t bg-muted/40 px-5 py-5 text-center text-[13px] text-muted-foreground">
            Need access? Contact your {client ? 'account manager' : 'administrator'}.
          </p>
        </section>
      </div>
    </main>
  )
}
