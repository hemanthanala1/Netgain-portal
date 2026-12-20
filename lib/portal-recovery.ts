import { createClient } from '@supabase/supabase-js'

export type RecoveryPortal = 'staff' | 'client'

export function recoveryPaths(portal: RecoveryPortal) {
  const login = portal === 'client' ? '/client/login' : '/login'
  return { login, request: login + '/forgot-password', reset: login + '/reset-password' }
}

const allowedOrigin = (process.env.NEXT_PUBLIC_PASSWORD_RECOVERY_ORIGIN || 'https://erp.netgainstudio.com').replace(/\/$/, '')

export function recoveryIsEnabled(origin: string) {
  return process.env.NEXT_PUBLIC_ENABLE_PASSWORD_RECOVERY === 'true' && origin === allowedOrigin
}

export function makeRecoveryRedirect(portal: RecoveryPortal, origin: string) {
  return recoveryIsEnabled(origin) ? allowedOrigin + recoveryPaths(portal).reset : null
}

export function recoveryPasswordError(password: string, confirmation: string) {
  if (password.length < 12 || !/[A-Z]/.test(password) || !/[0-9]/.test(password) || !/[^\p{L}\p{N}\s]/u.test(password))
    return 'Use at least 12 characters, including an uppercase letter, a number, and a symbol.'
  return password === confirmation ? '' : 'The passwords don’t match.'
}

export function createRecoveryStorage(key: string, verifierStore: Storage) {
  const memory = new Map<string, string>()
  const verifier = key + '-code-verifier'
  return {
    getItem: (name: string) => name === verifier ? verifierStore.getItem(name) : memory.get(name) ?? null,
    setItem: (name: string, value: string) => name === verifier ? verifierStore.setItem(name, value) : void memory.set(name, value),
    removeItem: (name: string) => name === verifier ? verifierStore.removeItem(name) : void memory.delete(name),
  }
}

export function createRecoveryAuth(portal: RecoveryPortal) {
  const configuredURL = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!configuredURL || !anonKey) throw new Error('Recovery is not configured.')
  const url = (configuredURL.includes('://') ? configuredURL : 'https://' + configuredURL + '.supabase.co')
    .replace(/\/(?:auth|rest)\/v1\/?$/, '')
  const key = 'netgain-pkce-recovery-' + portal
  // The verifier can cross tabs on this origin. The recovery session cannot be persisted
  // or replace either portal's regular session.
  return createClient(url, anonKey, {
    auth: {
      storage: createRecoveryStorage(key, window.localStorage),
      storageKey: key,
      flowType: 'pkce',
      persistSession: true,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  })
}

export async function exchangeRecoveryCode(auth: ReturnType<typeof createRecoveryAuth>, code: string) {
  const { data, error } = await auth.auth.exchangeCodeForSession(code)
  // The auth SDK returns this marker for recovery PKCE but omits it from AuthTokenResponse.
  return !error && 'redirectType' in data && data.redirectType === 'recovery' && !!data.session
}
