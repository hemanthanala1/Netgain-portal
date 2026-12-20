'use client'

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[]
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
  prompt(): Promise<void>
}

export type PwaPlatform = 'ios' | 'android' | 'desktop'

interface PwaContextValue {
  canPrompt: boolean
  isInstalled: boolean
  installing: boolean
  platform: PwaPlatform
  triggerInstall: () => Promise<'accepted' | 'dismissed' | 'unavailable'>
}

const PwaContext = createContext<PwaContextValue>({
  canPrompt: false,
  isInstalled: false,
  installing: false,
  platform: 'desktop',
  triggerInstall: async () => 'unavailable',
})

const INSTALL_CHOICE_TIMEOUT_MS = 15000

function detectPlatform(): PwaPlatform {
  if (typeof navigator === 'undefined') return 'desktop'
  const ua = navigator.userAgent || ''
  const isIos = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  if (isIos) return 'ios'
  if (/Android/i.test(ua)) return 'android'
  return 'desktop'
}

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false
  const iosStandalone = Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone)
  return iosStandalone || window.matchMedia('(display-mode: standalone)').matches
}

export function PwaProvider({ children }: { children: ReactNode }) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null)
  const [isInstalled, setIsInstalled] = useState(false)
  const [installing, setInstalling] = useState(false)
  const [platform, setPlatform] = useState<PwaPlatform>('desktop')

  useEffect(() => {
    let active = true

    queueMicrotask(() => {
      if (!active) return
      setPlatform(detectPlatform())
      setIsInstalled(detectStandalone())
    })

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch((err) => {
        console.warn('[PWA] Service worker registration failed:', err)
      })
    }

    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault()
      setDeferredPrompt(event as BeforeInstallPromptEvent)
    }

    const onAppInstalled = () => {
      setIsInstalled(true)
      setDeferredPrompt(null)
    }

    const standaloneQuery = window.matchMedia('(display-mode: standalone)')
    const onDisplayChange = (e: MediaQueryListEvent) => {
      setIsInstalled(e.matches || detectStandalone())
    }

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt)
    window.addEventListener('appinstalled', onAppInstalled)
    standaloneQuery.addEventListener('change', onDisplayChange)

    return () => {
      active = false
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt)
      window.removeEventListener('appinstalled', onAppInstalled)
      standaloneQuery.removeEventListener('change', onDisplayChange)
    }
  }, [])

  const triggerInstall = useCallback(async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    if (!deferredPrompt) return 'unavailable'
    setInstalling(true)
    let timeoutId: ReturnType<typeof setTimeout> | undefined
    try {
      await deferredPrompt.prompt()
      const choice = await Promise.race([
        deferredPrompt.userChoice,
        new Promise<null>((resolve) => {
          timeoutId = setTimeout(() => resolve(null), INSTALL_CHOICE_TIMEOUT_MS)
        }),
      ])
      if (!choice) return 'unavailable'
      if (choice.outcome === 'accepted') {
        setIsInstalled(true)
        setDeferredPrompt(null)
      }
      return choice.outcome
    } catch {
      return 'unavailable'
    } finally {
      if (timeoutId) clearTimeout(timeoutId)
      setInstalling(false)
    }
  }, [deferredPrompt])

  return (
    <PwaContext.Provider
      value={{
        canPrompt: Boolean(deferredPrompt),
        isInstalled,
        installing,
        platform,
        triggerInstall,
      }}
    >
      {children}
    </PwaContext.Provider>
  )
}

export function usePwaInstall() {
  return useContext(PwaContext)
}
