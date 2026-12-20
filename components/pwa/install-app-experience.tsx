'use client'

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
    <div className="inline-flex flex-col items-center gap-2 rounded-xl border border-border bg-white p-2.5 shadow-sm">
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
          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary/10 font-mono text-xs font-semibold text-primary">1</span>
          <div>
            <p className="font-medium text-foreground">Open in Safari on iPhone or iPad</p>
            <p className="text-xs text-muted-foreground mt-0.5">Visit <span className="font-mono text-foreground">erp.netgainstudio.com</span> in Safari.</p>
          </div>
        </li>
        <li className="flex items-start gap-3">
          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary/10 font-mono text-xs font-semibold text-primary">2</span>
          <div>
            <p className="font-medium text-foreground inline-flex items-center gap-1.5">Tap the Share button <Share2 size={14} className="text-primary" /></p>
            <p className="text-xs text-muted-foreground mt-0.5">Located in Safari&apos;s bottom or top toolbar.</p>
          </div>
        </li>
        <li className="flex items-start gap-3">
          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary/10 font-mono text-xs font-semibold text-primary">3</span>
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
        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary/10 font-mono text-xs font-semibold text-primary">1</span>
        <div>
          <p className="font-medium text-foreground">Open in Chrome or Edge on Android</p>
          <p className="text-xs text-muted-foreground mt-0.5">Visit <span className="font-mono text-foreground">erp.netgainstudio.com</span> on your phone.</p>
        </div>
      </li>
      <li className="flex items-start gap-3">
        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary/10 font-mono text-xs font-semibold text-primary">2</span>
        <div>
          <p className="font-medium text-foreground">Tap &ldquo;Install App&rdquo; or browser menu (&#8942;)</p>
          <p className="text-xs text-muted-foreground mt-0.5">Select &ldquo;Install app&rdquo; or &ldquo;Add to Home screen&rdquo;.</p>
        </div>
      </li>
      <li className="flex items-start gap-3">
        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary/10 font-mono text-xs font-semibold text-primary">3</span>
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
  const { canPrompt, isInstalled, installing, platform, triggerInstall } = usePwaInstall()
  const [selectedGuide, setSelectedGuide] = useState<'ios' | 'android'>('android')
  const [copied, setCopied] = useState(false)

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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <div className="mb-1 inline-flex w-fit items-center gap-2 rounded-full border border-border bg-muted/60 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            <Smartphone size={13} /> Mobile App Setup
          </div>
          <DialogTitle>Download Netgain Portal to your phone</DialogTitle>
          <DialogDescription>
            Install directly from your browser — no App Store or Play Store download needed.
          </DialogDescription>
        </DialogHeader>

        {isInstalled ? (
          <div className="flex items-center gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm">
            <CheckCircle2 size={20} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
            <div>
              <p className="font-semibold text-foreground">App installed on this device</p>
              <p className="text-xs text-muted-foreground mt-0.5">Open Netgain Portal from your home screen anytime.</p>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {canPrompt && (
              <div className="rounded-xl border border-primary/25 bg-primary/5 p-3.5">
                <p className="text-xs font-medium text-foreground mb-2.5">Your browser supports one-tap installation:</p>
                <Button
                  type="button"
                  className="w-full h-11 rounded-xl gap-2"
                  disabled={installing}
                  onClick={() => void triggerInstall()}
                >
                  {installing ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
                  {installing ? 'Preparing install…' : 'Install Netgain Portal now'}
                </Button>
              </div>
            )}

            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-muted p-1">
              <button
                type="button"
                onClick={() => setSelectedGuide('android')}
                className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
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
                className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                  selectedGuide === 'ios'
                    ? 'bg-card text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                iPhone / iPad (Safari)
              </button>
            </div>

            <PlatformSteps guide={selectedGuide} />

            {platform === 'desktop' && (
              <div className="flex items-center gap-4 rounded-xl border border-border bg-muted/30 p-3.5">
                <PortalQrCode size={92} />
                <div className="min-w-0 flex-1 space-y-2">
                  <p className="text-xs font-semibold text-foreground">On your computer?</p>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Point your phone camera at this QR code to open and install on mobile.
                  </p>
                  <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 text-xs" onClick={handleCopy}>
                    {copied ? <Check size={13} /> : <Copy size={13} />}
                    {copied ? 'Link copied' : 'Copy portal link'}
                  </Button>
                </div>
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
  const { canPrompt, isInstalled, installing, triggerInstall } = usePwaInstall()
  const [modalOpen, setModalOpen] = useState(false)

  const handleClick = async () => {
    if (canPrompt) {
      const outcome = await triggerInstall()
      if (outcome !== 'unavailable') return
    }
    setModalOpen(true)
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        disabled={installing}
        className={className}
      >
        {installing ? (
          <Loader2 size={17} className="animate-spin" aria-hidden="true" />
        ) : isInstalled ? (
          <CheckCircle2 size={17} aria-hidden="true" />
        ) : (
          <Smartphone size={17} aria-hidden="true" />
        )}
        <span>{installing ? 'Installing…' : isInstalled ? installedLabel : label}</span>
      </button>
      <InstallAppModal open={modalOpen} onOpenChange={setModalOpen} />
    </>
  )
}

export function MobileInstallHubCard() {
  const { canPrompt, isInstalled, installing, platform, triggerInstall } = usePwaInstall()
  const [activeOs, setActiveOs] = useState<'android' | 'ios'>('android')
  const [copied, setCopied] = useState(false)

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
    if (canPrompt) {
      await triggerInstall()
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
    <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr] items-center">
      <div className="space-y-5">
        <div className="inline-flex rounded-xl border border-border bg-muted/60 p-1" role="tablist" aria-label="Choose phone type">
          <button
            type="button"
            role="tab"
            aria-selected={activeOs === 'android'}
            onClick={() => setActiveOs('android')}
            className={`min-h-[40px] rounded-lg px-4 text-xs font-semibold transition-all ${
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
            className={`min-h-[40px] rounded-lg px-4 text-xs font-semibold transition-all ${
              activeOs === 'ios'
                ? 'bg-card text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            iPhone / iPad (Safari)
          </button>
        </div>

        <div className="rounded-2xl border border-border bg-card p-5 sm:p-6">
          <PlatformSteps guide={activeOs} />

          <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-border pt-4">
            {isInstalled ? (
              <span className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 size={17} /> Installed on this device
              </span>
            ) : canPrompt ? (
              <Button type="button" className="min-h-[44px] rounded-xl gap-2 px-5" disabled={installing} onClick={() => void handleInstallAction()}>
                {installing ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
                {installing ? 'Installing…' : 'Download to this device'}
              </Button>
            ) : (
              <Button type="button" variant="outline" className="min-h-[44px] rounded-xl gap-2 px-4" onClick={handleCopyLink}>
                {copied ? <Check size={16} /> : <Copy size={16} />}
                {copied ? 'Portal URL copied' : 'Copy portal link for phone'}
              </Button>
            )}
            <a
              href="/client/login"
              className="inline-flex min-h-[44px] items-center gap-1.5 px-3 text-sm font-semibold text-primary hover:underline"
            >
              Open client sign-in <ExternalLink size={14} />
            </a>
          </div>
        </div>
      </div>

      <div className="flex flex-col items-center justify-center rounded-2xl border border-border bg-card p-6 text-center">
        <PortalQrCode size={156} />
        <p className="mt-4 text-sm font-semibold tracking-tight text-foreground">Scan with your phone camera</p>
        <p className="mt-1 max-w-[28ch] text-xs leading-relaxed text-muted-foreground">
          Opens Netgain Portal directly in your mobile browser — tap &ldquo;Install&rdquo; or &ldquo;Add to Home Screen&rdquo; to keep it on your phone.
        </p>
        <span className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/50 px-3 py-1 font-mono text-[11px] text-muted-foreground">
          <span className="size-1.5 rounded-full bg-emerald-500" />
          Works on iOS &amp; Android · No app store required
        </span>
      </div>
    </div>
  )
}

export function getPlatformLabel(platform: PwaPlatform) {
  if (platform === 'ios') return 'iOS Safari'
  if (platform === 'android') return 'Android Chrome'
  return 'Mobile & Desktop'
}
