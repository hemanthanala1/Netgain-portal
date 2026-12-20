'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import {
  Check, CheckCircle2, Copy, Download, ExternalLink, Loader2, Share2, Smartphone,
} from '@/components/ui/icons'
import { Button } from '@/components/ui/button'
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { usePwaInstall, type PwaPlatform } from './pwa-provider'

const PORTAL_FALLBACK_URL = 'https://erp.netgainstudio.com/'

export function PortalQrCode({ size = 148 }: { size?: number }) {
  const [dataUrl, setDataUrl] = useState<string>('')
  const [portalUrl, setPortalUrl] = useState<string>(PORTAL_FALLBACK_URL)

  useEffect(() => {
    const targetUrl = typeof window !== 'undefined' ? window.location.origin : PORTAL_FALLBACK_URL
    let active = true
    queueMicrotask(() => {
      if (active) setPortalUrl(targetUrl)
    })
    QRCode.toDataURL(targetUrl, {
      width: size * 2,
      margin: 1,
      color: { dark: '#042a22', light: '#ffffff' },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (active) setDataUrl(url)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [size])

  return (
    <div className="inline-flex flex-col items-center gap-2 rounded-xl border border-border dark:border-white/20 bg-white p-2.5 shadow-sm">
      {dataUrl ? (
        <img
          src={dataUrl}
          alt={`QR code to open ${portalUrl} on your phone`}
          width={size}
          height={size}
          className="rounded-lg block"
        />
      ) : (
        <div
          style={{ width: size, height: size }}
          className="grid place-items-center rounded-lg bg-muted/40 text-muted-foreground"
          aria-hidden="true"
        >
          <Smartphone size={28} />
        </div>
      )}
    </div>
  )
}

function PlatformSteps({ guide }: { guide: 'ios' | 'android' }) {
  if (guide === 'ios') {
    return (
      <ol className="space-y-3 text-sm">
        <li className="flex items-start gap-3">
          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-orchid-soft font-mono text-xs font-semibold text-orchid">1</span>
          <div>
            <p className="font-medium text-foreground">Open in Safari on iPhone or iPad</p>
            <p className="text-xs text-muted-foreground mt-0.5">Visit <span className="font-mono text-foreground">erp.netgainstudio.com</span> in Safari.</p>
          </div>
        </li>
        <li className="flex items-start gap-3">
          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-orchid-soft font-mono text-xs font-semibold text-orchid">2</span>
          <div>
            <p className="font-medium text-foreground inline-flex items-center gap-1.5">Tap the Share button <Share2 size={14} className="text-orchid" /></p>
            <p className="text-xs text-muted-foreground mt-0.5">Located in Safari&apos;s bottom or top toolbar.</p>
          </div>
        </li>
        <li className="flex items-start gap-3">
          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-orchid-soft font-mono text-xs font-semibold text-orchid">3</span>
          <div>
            <p className="font-medium text-foreground">Tap &ldquo;Add to Home Screen&rdquo;</p>
            <p className="text-xs text-muted-foreground mt-0.5">Confirm &ldquo;Add&rdquo; — Netgain Portal opens full-screen like a native app with push alerts.</p>
          </div>
        </li>
      </ol>
    )
  }

  return (
    <ol className="space-y-3 text-sm">
      <li className="flex items-start gap-3">
        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-orchid-soft font-mono text-xs font-semibold text-orchid">1</span>
        <div>
          <p className="font-medium text-foreground">Open in Chrome or Edge on Android</p>
          <p className="text-xs text-muted-foreground mt-0.5">Visit <span className="font-mono text-foreground">erp.netgainstudio.com</span> on your phone.</p>
        </div>
      </li>
      <li className="flex items-start gap-3">
        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-orchid-soft font-mono text-xs font-semibold text-orchid">2</span>
        <div>
          <p className="font-medium text-foreground">Tap &ldquo;Install App&rdquo; or browser menu (&#8942;)</p>
          <p className="text-xs text-muted-foreground mt-0.5">Select &ldquo;Install app&rdquo; or &ldquo;Add to Home screen&rdquo;.</p>
        </div>
      </li>
      <li className="flex items-start gap-3">
        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-orchid-soft font-mono text-xs font-semibold text-orchid">3</span>
        <div>
          <p className="font-medium text-foreground">Launch from your app drawer</p>
          <p className="text-xs text-muted-foreground mt-0.5">Runs standalone with instant document, invoice, and meeting notifications.</p>
        </div>
      </li>
    </ol>
  )
}

export function InstallAppModal({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { canPrompt, isInstalled, platform, triggerInstall } = usePwaInstall()
  const [selectedGuide, setSelectedGuide] = useState<'ios' | 'android'>('android')
  const [copied, setCopied] = useState(false)
  const [modalInstalling, setModalInstalling] = useState(false)
  const [promptUnavailable, setPromptUnavailable] = useState(false)

  useEffect(() => {
    let active = true
    queueMicrotask(() => {
      if (!active) return
      if (platform === 'ios') setSelectedGuide('ios')
      else setSelectedGuide('android')
    })
    return () => {
      active = false
    }
  }, [platform])

  const handleCopy = async () => {
    const url = typeof window !== 'undefined' ? window.location.origin : PORTAL_FALLBACK_URL
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  const handleModalInstall = async () => {
    setModalInstalling(true)
    setPromptUnavailable(false)
    try {
      const outcome = await triggerInstall()
      if (outcome === 'unavailable') {
        setPromptUnavailable(true)
      }
    } finally {
      setModalInstalling(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md [&>button]:size-11 [&>button]:right-1.5 [&>button]:top-1.5">
        <DialogHeader>
          <div className="mb-1 inline-flex w-fit items-center gap-2 rounded-full border border-border bg-muted/60 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            <Smartphone size={13} /> Mobile App Setup
          </div>
          <DialogTitle>Download Netgain Portal to your phone</DialogTitle>
          <DialogDescription>
            Install directly from your mobile browser or scan the QR code below.
          </DialogDescription>
        </DialogHeader>

        {isInstalled ? (
          <div className="flex items-center gap-3 rounded-xl border border-orchid/30 bg-orchid-soft/70 p-4 text-sm">
            <CheckCircle2 size={20} className="shrink-0 text-orchid" />
            <div>
              <p className="font-semibold text-foreground">App installed on this device</p>
              <p className="text-xs text-muted-foreground mt-0.5">Open Netgain Portal from your home screen anytime.</p>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {platform === 'desktop' && (
              <div className="flex items-center gap-4 rounded-xl border border-border bg-muted/30 p-3.5">
                <PortalQrCode size={96} />
                <div className="min-w-0 flex-1 space-y-2">
                  <p className="text-xs font-semibold text-foreground">Scan with your phone camera</p>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Opens Netgain Portal on your phone so you can install it to your home screen.
                  </p>
                  <Button type="button" variant="outline" className="min-h-[44px] h-11 gap-1.5 px-3.5 text-xs" onClick={handleCopy}>
                    {copied ? <Check size={14} /> : <Copy size={14} />}
                    {copied ? 'Link copied' : 'Copy portal link'}
                  </Button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-muted p-1">
              <button
                type="button"
                onClick={() => setSelectedGuide('android')}
                className={`min-h-[44px] rounded-lg text-xs font-semibold transition-colors ${
                  selectedGuide === 'android'
                    ? 'bg-card text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Android (Chrome)
              </button>
              <button
                type="button"
                onClick={() => setSelectedGuide('ios')}
                className={`min-h-[44px] rounded-lg text-xs font-semibold transition-colors ${
                  selectedGuide === 'ios'
                    ? 'bg-card text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                iPhone / iPad (Safari)
              </button>
            </div>

            <PlatformSteps guide={selectedGuide} />

            {canPrompt && (
              <div className="rounded-xl border border-orchid/25 bg-orchid-soft/50 p-3.5">
                <p className="text-xs font-medium text-foreground mb-2.5">
                  {platform === 'desktop'
                    ? 'Or install on this computer as well:'
                    : 'Your browser supports one-tap installation:'}
                </p>
                <Button
                  type="button"
                  className="w-full min-h-[44px] h-11 rounded-xl gap-2 bg-foreground text-background hover:bg-orchid hover:text-white dark:hover:text-background"
                  disabled={modalInstalling}
                  onClick={() => void handleModalInstall()}
                >
                  {modalInstalling ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
                  {modalInstalling
                    ? 'Opening prompt…'
                    : platform === 'desktop'
                      ? 'Install on this computer'
                      : 'Install Netgain Portal now'}
                </Button>
                {promptUnavailable && (
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    Browser prompt wasn&apos;t completed — follow the steps above or scan the QR code on your phone.
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

export function InstallAppButton({
  className,
  label = 'Install on phone',
  installedLabel = 'App installed',
}: {
  className?: string
  label?: string
  installedLabel?: string
}) {
  const { canPrompt, isInstalled, platform, triggerInstall } = usePwaInstall()
  const [modalOpen, setModalOpen] = useState(false)
  const [buttonInstalling, setButtonInstalling] = useState(false)

  const handleClick = async () => {
    if (platform === 'desktop' || !canPrompt) {
      setModalOpen(true)
      return
    }
    setButtonInstalling(true)
    try {
      const outcome = await triggerInstall()
      if (outcome === 'unavailable') {
        setModalOpen(true)
      }
    } finally {
      setButtonInstalling(false)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        disabled={buttonInstalling}
        className={className}
      >
        {buttonInstalling ? (
          <Loader2 size={17} className="animate-spin" aria-hidden="true" />
        ) : isInstalled ? (
          <CheckCircle2 size={17} aria-hidden="true" />
        ) : (
          <Smartphone size={17} aria-hidden="true" />
        )}
        <span>{buttonInstalling ? 'Opening…' : isInstalled ? installedLabel : label}</span>
      </button>
      <InstallAppModal open={modalOpen} onOpenChange={setModalOpen} />
    </>
  )
}

export function MobileInstallHubCard() {
  const { canPrompt, isInstalled, platform, triggerInstall } = usePwaInstall()
  const [activeOs, setActiveOs] = useState<'android' | 'ios'>('android')
  const [copied, setCopied] = useState(false)
  const [hubInstalling, setHubInstalling] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)

  useEffect(() => {
    let active = true
    queueMicrotask(() => {
      if (!active) return
      if (platform === 'ios') setActiveOs('ios')
    })
    return () => {
      active = false
    }
  }, [platform])

  const handleInstallAction = async () => {
    if (platform === 'desktop' || !canPrompt) {
      setModalOpen(true)
      return
    }
    setHubInstalling(true)
    try {
      const outcome = await triggerInstall()
      if (outcome === 'unavailable') {
        setModalOpen(true)
      }
    } finally {
      setHubInstalling(false)
    }
  }

  const handleCopyLink = async () => {
    const url = typeof window !== 'undefined' ? window.location.origin : PORTAL_FALLBACK_URL
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="grid gap-6 lg:gap-10 lg:grid-cols-[1.15fr_0.85fr] items-stretch">
      <div className="flex flex-col gap-4 min-w-0">
        <div className="inline-flex w-fit rounded-xl border border-border bg-muted/60 p-1" role="tablist" aria-label="Choose phone type">
          <button
            type="button"
            role="tab"
            aria-selected={activeOs === 'android'}
            onClick={() => setActiveOs('android')}
            className={`min-h-[44px] rounded-lg px-4 text-xs font-semibold transition-all ${
              activeOs === 'android'
                ? 'bg-card text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Android (Chrome)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeOs === 'ios'}
            onClick={() => setActiveOs('ios')}
            className={`min-h-[44px] rounded-lg px-4 text-xs font-semibold transition-all ${
              activeOs === 'ios'
                ? 'bg-card text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            iPhone / iPad (Safari)
          </button>
        </div>

        <div className="flex flex-1 flex-col justify-between rounded-2xl border border-border bg-card p-5 sm:p-6">
          <PlatformSteps guide={activeOs} />

          <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-border pt-4">
            {isInstalled ? (
              <span className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-orchid/30 bg-orchid-soft/70 px-4 text-sm font-semibold text-orchid">
                <CheckCircle2 size={17} /> Installed on this device
              </span>
            ) : canPrompt && platform !== 'desktop' ? (
              <Button
                type="button"
                className="min-h-[44px] rounded-xl gap-2 px-5 bg-foreground text-background hover:bg-orchid hover:text-white dark:hover:text-background"
                disabled={hubInstalling}
                onClick={() => void handleInstallAction()}
              >
                {hubInstalling ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
                {hubInstalling ? 'Opening…' : 'Download to this device'}
              </Button>
            ) : (
              <Button type="button" variant="outline" className="min-h-[44px] rounded-xl gap-2 px-4" onClick={handleCopyLink}>
                {copied ? <Check size={16} /> : <Copy size={16} />}
                {copied ? 'Portal URL copied' : 'Copy portal link for phone'}
              </Button>
            )}
            <Link
              href="/client/login"
              prefetch={false}
              className="inline-flex min-h-[44px] items-center gap-1.5 px-3 text-sm font-semibold text-orchid hover:underline"
            >
              Open client sign-in <ExternalLink size={14} />
            </Link>
          </div>
        </div>
      </div>

      <div className="flex h-full flex-col items-center justify-center rounded-2xl border border-border bg-card p-6 text-center">
        <PortalQrCode size={156} />
        <p className="mt-4 text-sm font-semibold tracking-tight text-foreground">Scan with your phone camera</p>
        <p className="mt-1 max-w-[28ch] text-xs leading-relaxed text-muted-foreground">
          Opens Netgain Portal directly in your mobile browser — tap &ldquo;Install&rdquo; or &ldquo;Add to Home Screen&rdquo; to keep it on your phone.
        </p>
        <span className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/50 px-3 py-1 font-mono text-[11px] text-muted-foreground">
          <span className="size-1.5 rounded-full bg-lime-brand" />
          Instant browser install · iOS &amp; Android
        </span>
      </div>

      <InstallAppModal open={modalOpen} onOpenChange={setModalOpen} />
    </div>
  )
}

export function getPlatformLabel(platform: PwaPlatform) {
  if (platform === 'ios') return 'iOS Safari'
  if (platform === 'android') return 'Android Chrome'
  return 'Mobile & Desktop'
}
