'use client'

import { PageLoadState } from '@/components/ui/page-load-state'
import { withPortalLoadDeadline } from '@/lib/portal-load'
import { UploadPicker } from '@/components/ui/upload-picker'
import { safeSettings, settingsError, sections, auditCsv, filterAudit } from '@/lib/workspace-settings'
import NextLink from 'next/link'
import { useState, useEffect, useRef, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Tabs, TabsContent } from '@/components/ui/tabs'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Checkbox } from '@/components/ui/checkbox'
import { Switch } from '@/components/ui/switch'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table'
import { Mail, MessageCircle, Smartphone, AlertTriangle, Save, Building2, User, CreditCard, MessageSquare, Cpu, Upload, Eye, EyeOff, CheckCircle2, Loader2, FileText, Trash2, Plus, Calendar, Link, Unlink, Shield, History, Bell, Sparkles, Search, HardDrive, Cloud, Layers, RefreshCw, Copy, Send, AlertCircle } from '@/components/ui/icons'
import { Badge } from '@/components/ui/badge'
import {
  fetchWhatsAppIntegrationStatus,
  testWhatsAppEdgeConnection,
  sendWhatsAppViaEdge,
  normalizeWhatsAppNumberClient,
  type WhatsAppIntegrationStatus,
} from '@/lib/whatsapp-client'
import { useToast } from '@/hooks/use-toast'
import { supabase } from '@/lib/supabase'
import { invalidateCache, invalidateCacheByPrefix } from '@/lib/data-cache'
import { invalidateSharedSettingsCache } from '@/lib/download-helper'
import { TemplateSelector, type TemplateId } from '@/components/ui/template-selector'
import { DocumentTemplatesTab } from '@/components/settings/document-templates-tab'
import { PageHeader } from '@/components/ui/page-header'
import { cn } from '@/lib/utils'
import { getGoogleDriveConnectionState, getGoogleDriveErrorMessage } from '@/lib/google-drive-feedback'

// Component definitions moved outside to prevent re-creation on each render
const FieldRow = ({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) => (
  <div className="grid grid-cols-1 md:grid-cols-3 items-start gap-4">
    <div className="mt-1 md:mt-2">
      <Label className="text-sm">{label}</Label>
      {hint && <p className="text-[10px] text-muted-foreground mt-0.5">{hint}</p>}
    </div>
    <div className="col-span-1 md:col-span-2">{children}</div>
  </div>
)

const isMaskedInput = (v: string) => Boolean(v && /^[•*]+$/.test(v.trim()))

const SECRET_FIELD_MAP: Record<string, { section: 'comm' | 'ai' | 'payment'; field: string }> = {
  smtp: { section: 'comm', field: 'smtpPass' },
  resend: { section: 'comm', field: 'resendApiKey' },
  sendgrid: { section: 'comm', field: 'sendgridApiKey' },
  wa: { section: 'comm', field: 'waToken' },
  twilioWaToken: { section: 'comm', field: 'twilioWaToken' },
  msg91: { section: 'comm', field: 'msg91Authkey' },
  twilio: { section: 'comm', field: 'twilioAuthToken' },
  textlocal: { section: 'comm', field: 'textlocalApiKey' },
  claude: { section: 'ai', field: 'claudeKey' },
  openai: { section: 'ai', field: 'openaiKey' },
  gemini: { section: 'ai', field: 'geminiKey' },
  supabaseAnon: { section: 'comm', field: 'supabaseAnonKey' },
  supabaseService: { section: 'comm', field: 'supabaseServiceKey' },
  rzp_secret: { section: 'payment', field: 'razorpaySecretKey' },
  rzp_webhook: { section: 'payment', field: 'razorpayWebhookSecret' },
}

const SecretField = ({
  id,
  value,
  onChange,
  placeholder,
  showKey,
  setShowKey,
  revealedValue,
  revealing,
  onReveal,
}: {
  id: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
  showKey: Record<string, boolean>
  setShowKey: (updater: (k: Record<string, boolean>) => Record<string, boolean>) => void
  revealedValue?: string
  revealing?: boolean
  onReveal?: (id: string) => void
}) => {
  const isRevealed = Boolean(showKey[id])
  const masked = isMaskedInput(value)
  const displayValue = isRevealed && masked && revealedValue !== undefined ? revealedValue : value

  return (
    <div className="relative">
      <Input
        type={isRevealed ? 'text' : 'password'}
        placeholder={placeholder}
        value={displayValue}
        onFocus={e => { if (masked && !isRevealed) e.currentTarget.select() }}
        onChange={e => onChange(e.target.value)}
        autoComplete="new-password"
        data-lpignore="true"
        data-1p-ignore="true"
        className="pr-10"
      />
      <Button
        type="button"
        variant="ghost"
        size="icon"
        disabled={revealing}
        aria-label={isRevealed ? 'Hide key' : 'Show key'}
        className="absolute right-1 top-1/2 -translate-y-1/2 h-7 w-7 text-muted-foreground hover:text-foreground"
        onClick={() => {
          if (!isRevealed && masked && revealedValue === undefined && onReveal) {
            onReveal(id)
          } else {
            setShowKey(k => ({ ...k, [id]: !k[id] }))
          }
        }}
      >
        {revealing ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : isRevealed ? (
          <EyeOff className="h-4 w-4" />
        ) : (
          <Eye className="h-4 w-4" />
        )}
      </Button>
    </div>
  )
}

function downloadSettingsFile(name:string,contents:string,type:string) {
  const url=URL.createObjectURL(new Blob([contents],{type:type+';charset=utf-8'}))
  const link=document.createElement('a')
  link.href=url
  link.download=name
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
}

const SETTINGS_DRAFT_KEY = 'nbos_settings_draft'

const removeWhiteBackground = (imageSrc: string): Promise<string> => {
  return new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = 'Anonymous'
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = img.width
      canvas.height = img.height
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        resolve(imageSrc)
        return
      }
      ctx.drawImage(img, 0, 0)
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height)
      const data = imageData.data
      
      const threshold = 225 // Threshold for white background (removes light gray/white)
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i]
        const g = data[i + 1]
        const b = data[i + 2]
        const a = data[i + 3]
        
        if (a > 0 && r > threshold && g > threshold && b > threshold) {
          data[i + 3] = 0 // Make pixel transparent
        }
      }
      ctx.putImageData(imageData, 0, 0)
      resolve(canvas.toDataURL('image/png'))
    }
    img.onerror = () => resolve(imageSrc)
    img.src = imageSrc
  })
}

const ImageUploader = ({ label, field, stateObj, setStateObj, toast }: { label: string; field: string; stateObj: any; setStateObj: (updater: (c: any) => any) => void; toast: any }) => {
  const [reading, setReading] = useState(false)
  const handleImageUpload = (file: File) => {
    setReading(true)
    const reader = new FileReader()
    const fail = () => {
      setReading(false)
      toast({ title: 'Unable to read image', variant: 'destructive' })
    }
    reader.onerror = fail
    reader.onload = async () => {
      try {
        const transparentBase64 = await removeWhiteBackground(reader.result as string)
        setStateObj(c => ({ ...c, [field]: transparentBase64 }))
        setReading(false)
        toast({ title: 'Image ready', description: 'Save your changes to keep the new image.' })
      } catch { fail() }
    }
    reader.readAsDataURL(file)
  }

  return (
    <FieldRow label={label}>
      <div className="flex flex-wrap items-center gap-3">
        {stateObj[field] && <img src={stateObj[field]} alt={label} className="h-12 w-auto object-contain bg-white/5 p-1 rounded border border-border" />}
        <UploadPicker compact label={(stateObj[field] ? 'Change ' : 'Upload ') + label}
          accept="image/*" count={stateObj[field] ? 1 : 0} busy={reading}
          busyLabel="Preparing image..." onPick={files => handleImageUpload(files[0])} />
        {stateObj[field] && <Button disabled={reading} variant="ghost" size="sm" className="text-red-400 hover:text-red-400 h-9" onClick={() => setStateObj(c => ({ ...c, [field]: '' }))}>Remove</Button>}
      </div>
    </FieldRow>
  )
}

function SettingsPageContent() {
  const { toast } = useToast()
  const searchParams = useSearchParams()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false)
  const [showKey, setShowKey] = useState<Record<string, boolean>>({})
  const [revealedSecrets, setRevealedSecrets] = useState<Record<string, string>>({})
  const [revealingKey, setRevealingKey] = useState<Record<string, boolean>>({})
  const [defaultTab, setDefaultTab] = useState(searchParams.get('tab') || 'company')

  const [company, setCompany] = useState({
    name: 'Netgain Studio',
    address: 'Hyderabad, Telangana, India',
    gst: '',
    pan: '',
    email: 'mail.netgain@gmail.com',
    website: 'netgain.studio',
    phone: '9347102347 | 9392469669',
    calBookingUrl: '',
    logo: '',
    stamp: '',
    signature: '',
    primaryColor: '#D4AF37',
    secondaryColor: '#1A1A1A',
    accentColor: '#3B82F6',
    passwordPolicy: 'strong',
    rateLimitRps: '10',
    backupFrequency: 'daily',
    notifyOnLogin: true,
    notifyOnInvoice: true,
    notifyOnProject: true,
    notifyOnSupport: true,
    sigQuotation: true,
    sigInvoice: true,
    sigSow: true,
    sigAgreement: true
  })

  const [founder, setFounder] = useState({
    name: '',
    designation: 'Founder & CEO',
    email: '',
    phone: '',
    signature: '',
  })

  const [bank, setBank] = useState({
    accountName: 'Netgain Studio',
    accountNumber: '',
    ifsc: '',
    bank: '',
    upiId: '',
  })

  const [comm, setComm] = useState({
    emailProvider: 'smtp',
    fromEmail: '', fromName: 'Netgain Studio',
    smtpHost: '', smtpPort: '587', smtpUser: '', smtpPass: '',
    resendApiKey: '', sendgridApiKey: '',
    waProvider: 'meta',
    waToken: '', waPhoneId: '',
    twilioWaSid: '', twilioWaToken: '', twilioWaPhoneNumber: '',
    smsProvider: 'MSG91',
    twilioAccountSid: '', twilioAuthToken: '', twilioSmsNumber: '',
    msg91Authkey: '', msg91TemplateId: '', textlocalApiKey: '',
    supabaseUrl: '', supabaseAnonKey: '', supabaseServiceKey: ''
  })

  const [ai, setAi] = useState({
    claudeKey: '', openaiKey: '', geminiKey: '', defaultProvider: 'claude',
  })

  const [docs, setDocs] = useState({
    tagline: 'Your Growth Partner, Powered by AI',
    quotationValidity: '14',
    paymentTermsOneTime: '50% advance to begin, 50% balance on final delivery',
    paymentTermsMonthly: 'Full monthly fee payable in advance each cycle',
    gstRate: '0',
    extraTerms: '',
    paymentSchedule: '- 50% advance payment to commence work\n- Remaining balance due upon project completion / monthly for retainers\n- All amounts are exclusive of applicable GST',
    paymentSchedules: [
      { id: '1', name: '50/50 Split', points: [{ label: 'Advance to begin', pct: 50 }, { label: 'Balance on delivery', pct: 50 }] },
      { id: '2', name: '100% Upfront', points: [{ label: 'Full Payment', pct: 100 }] },
      { id: '3', name: '40/40/20 Split', points: [{ label: 'Advance', pct: 40 }, { label: 'Milestone 1', pct: 40 }, { label: 'Final Delivery', pct: 20 }] }
    ],
    invoiceTerms: 'Payment is due within 10 days of invoice date.\nLate payments attract 2% per month penalty.\nAccepted: NEFT / IMPS / UPI / Cheque',
    invoiceNotes: 'Thank you for your business!',
    invoicePaymentInstructions: 'Please transfer the payment to our bank account or scan the UPI QR code.',
    invoiceFooter: 'Netgain Studio | mail.netgain@gmail.com | 9347102347',
    invoiceAdditionalText: '',
    sowTimeline: 'As agreed in the approved project plan',
    sowObjectives: 'Deliver the outcomes agreed in the approved quotation and project plan.',
    sowDeliverables: '',
    sowExclusions: 'Third-party subscriptions, hosting, domain renewal, and paid advertising spend',
    sowRevisions: 'Two rounds of revisions per deliverable',
    sowConfidentiality: 'Both parties will protect confidential information shared for this engagement.',
    sowJurisdiction: 'Hyderabad, Telangana, India',
    agreementPaymentTerms: 'Invoices will be raised against the approved project milestones.',
    agreementConfidentiality: 'Both parties will protect confidential information shared for this engagement.',
    agreementLiability: '',
    agreementRevisions: 'Changes outside the agreed scope require written approval and may affect fees or timeline.',
    agreementDisputeResolution: 'The parties will first attempt to resolve disputes through good-faith discussion.',
    agreementIp: 'Project intellectual property transfers to the client after final payment.',
    agreementCancellation: 'Either party may terminate this agreement with 30 days written notice.',
    agreementJurisdiction: 'Hyderabad, Telangana, India',
    agreementDuration: '',
    quotationPrefix: 'QT-',
    invoicePrefix: 'INV-',
    agreementPrefix: 'AGR-',
    sowPrefix: 'SOW-',
    taxRateTDS: '10'
  })

  const [payment, setPayment] = useState({
    razorpayEnabled: false,
    razorpayMode: 'test',
    razorpayKeyId: '',
    razorpaySecretKey: '',
    razorpayWebhookSecret: '',
    currency: 'INR'
  })

  const [storage, setStorage] = useState({
    enableGoogleDrive: false,
    enableClientUpload: false,
    allowFolderUpload: false,
    allowLargeFiles: false,
    defaultLocation: 'internal',
    autoCreateFolder: false,
    syncPermissions: false,
    enableActivityLog: false,
    enablePreview: false
  })

  const [isGoogleConnected, setIsGoogleConnected] = useState(false)
  const [googleEmail, setGoogleEmail] = useState<string | null>(null)
  const [driveConn, setDriveConn] = useState<{ connected: boolean; status?: string; email?: string; storageUsed?: number; storageTotal?: number } | null>(null)
  const driveConnectionState = getGoogleDriveConnectionState(driveConn)
  const [loadingDriveConn, setLoadingDriveConn] = useState(false)
  const [actioningDriveConn, setActioningDriveConn] = useState(false)
  const [testingChannel, setTestingChannel] = useState<string | null>(null)
  const [disconnecting, setDisconnecting] = useState(false)
  const [waEdgeStatus, setWaEdgeStatus] = useState<WhatsAppIntegrationStatus | null>(null)
  const [loadingWaStatus, setLoadingWaStatus] = useState(false)
  const [sendingWaTest, setSendingWaTest] = useState(false)
  const [waTestForm, setWaTestForm] = useState({
    to: '',
    mode: 'template' as 'template' | 'text',
    templateName: 'hello_world',
    templateLanguage: 'en_US',
    text: 'Hello! This is a test message from Netgain Studio ERP.',
  })
  const [waTestResult, setWaTestResult] = useState<{ ok: boolean; message: string; messageId?: string } | null>(null)
  const [showLegacyWaFields, setShowLegacyWaFields] = useState(false)
  
  // Audit Logs State
  const [auditLogs, setAuditLogs] = useState<any[]>([])
  const [auditLoadState, setAuditLoadState] = useState<'loading' | 'ready' | 'error'>('loading')
  const auditLoadId = useRef(0)
  const [auditSearch, setAuditSearch] = useState('')
  const [auditFilter, setAuditFilter] = useState('all')
  const revision=useRef<string|null>(null)
  const draftKey=useRef('')
  const hasUnsavedRef = useRef(false)
  const hydratedRef = useRef(false)
  const authedLoadDoneRef = useRef(false)
  const baselineSnapshotRef = useRef<string | null>(null)
  const skipNextDirtyCheckRef = useRef(false)

  useEffect(() => {
    hasUnsavedRef.current = hasUnsavedChanges
  }, [hasUnsavedChanges])

  useEffect(() => {
    if (!hydratedRef.current || typeof window === 'undefined') return
    const currentSnapshot = JSON.stringify({ company, founder, bank, comm, ai, docs, payment, storage })

    if (skipNextDirtyCheckRef.current) {
      skipNextDirtyCheckRef.current = false
      baselineSnapshotRef.current = currentSnapshot
      return
    }

    if (baselineSnapshotRef.current === null) {
      baselineSnapshotRef.current = currentSnapshot
      return
    }

    const isDirty = currentSnapshot !== baselineSnapshotRef.current
    if (isDirty) {
      setSaved(false)
      if (!hasUnsavedRef.current) {
        hasUnsavedRef.current = true
        setHasUnsavedChanges(true)
      }
      try {
        sessionStorage.setItem(draftKey.current,JSON.stringify({revision:revision.current,values:safeSettings({company,founder,bank,comm,ai,docs,payment,storage})}))
      } catch { /* ignore storage quota errors */ }
    } else {
      hasUnsavedRef.current=false
      setHasUnsavedChanges(false)
      try {
        sessionStorage.removeItem(draftKey.current)
      } catch { /* ignore */ }
    }
  }, [company, founder, bank, comm, ai, docs, payment, storage])

  const refreshWhatsAppEdgeStatus = async (pingMeta = true) => {
    setLoadingWaStatus(true)
    try {
      const status = await fetchWhatsAppIntegrationStatus(pingMeta)
      setWaEdgeStatus((prev) => {
        if (!status) return status
        // Keep the last verified phone profile & webhook subscription intact during
        // non-Meta telemetry refreshes (pingMeta = false) so Connected Phone doesn't clear.
        if (!pingMeta && status.edgeDeployed && !status.connectionError) {
          return {
            ...status,
            phoneProfile: status.phoneProfile ?? prev?.phoneProfile ?? null,
            wabaWebhook: status.wabaWebhook ?? prev?.wabaWebhook ?? null,
          }
        }
        return status
      })
    } finally {
      setLoadingWaStatus(false)
    }
  }

  const applySettingsBundle = (bundle: any, options?: { markBaseline?: boolean }) => {
    if (!bundle || typeof bundle !== 'object') return
    if (options?.markBaseline) {
      skipNextDirtyCheckRef.current = true
    }
    if (bundle.company)  setCompany(bundle.company)
    if (bundle.founder)  setFounder(f => ({ ...f, ...bundle.founder }))
    if (bundle.bank)     setBank(b => ({ ...b, ...bundle.bank }))
    if (bundle.comm)     setComm(c => ({ ...c, ...bundle.comm }))
    if (bundle.ai)       setAi(a => ({ ...a, ...bundle.ai }))
    if (bundle.docs)     setDocs(d => ({ ...d, ...bundle.docs }))
    if (bundle.payment)  setPayment(p => ({ ...p, ...bundle.payment }))
    if (bundle.storage)  setStorage(s => ({ ...s, ...bundle.storage }))
    if (bundle.isGoogleConnected !== undefined) setIsGoogleConnected(bundle.isGoogleConnected)
    if (bundle.googleEmail !== undefined) setGoogleEmail(bundle.googleEmail)
  }

  const handleRevealSecret = async (id: string) => {
    const target = SECRET_FIELD_MAP[id]
    if (!target) {
      setShowKey(k => ({ ...k, [id]: true }))
      return
    }
    setRevealingKey(r => ({ ...r, [id]: true }))
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const token = session?.access_token
      if (!token) {
        toast({ title: 'Session Required', description: 'Please sign in again to reveal saved credentials.', variant: 'destructive' })
        return
      }
      const res = await fetch('/api/settings/reveal', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(target),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(json?.error || 'Could not reveal credential')
      }
      setRevealedSecrets(prev => ({ ...prev, [id]: String(json?.value || '') }))
      setShowKey(k => ({ ...k, [id]: true }))
    } catch (err: any) {
      toast({ title: 'Reveal Failed', description: err?.message || 'Unable to reveal saved credential.', variant: 'destructive' })
    } finally {
      setRevealingKey(r => ({ ...r, [id]: false }))
    }
  }

  const [loadError,setLoadError]=useState('')
  const loadId=useRef(0)
  const initial=useRef({company,founder,bank,comm,ai,docs,payment,storage})
  const loadAuditLogs = async () => {
    const requestId = ++auditLoadId.current
    setAuditLoadState('loading')
    try {
      const { data, error } = await withPortalLoadDeadline(signal =>
        supabase.from('system_activities').select('*').order('created_at', { ascending: false }).limit(500).abortSignal(signal)
      )
      if (requestId !== auditLoadId.current) return
      if (error || !data) throw error || new Error('Audit history unavailable')
      setAuditLogs(data)
      setAuditLoadState('ready')
    } catch {
      if (requestId === auditLoadId.current) setAuditLoadState('error')
    }
  }

  const loadSettings = async (overrideToken?: string) => {
    const requestId=++loadId.current
    try {
      const [settings, registry] = await Promise.all([
        withPortalLoadDeadline(async signal => {
          const { data: { session } } = await supabase.auth.getSession()
          const token = overrideToken || session?.access_token
          if (!token || !session?.user) throw new Error('Sign in again to load workspace settings.')
          const res = await fetch('/api/settings', {headers:{Authorization:'Bearer '+token},cache:'no-store',signal})
          const data = await res.json()
          if (!res.ok || !data?.comm || !data?.company) throw new Error(data?.error || 'Full workspace settings could not be loaded.')
          return { data, userId: session.user.id }
        }),
        withPortalLoadDeadline(async signal => {
          const res = await fetch('/api/document-templates', { cache:'no-store', signal })
          return res.ok ? await res.json() : null
        }, 3500).catch(() => null),
      ])
      if(requestId!==loadId.current) return
      const { data, userId } = settings
      void loadAuditLogs()
      authedLoadDoneRef.current=true
      setLoadError('')
      if(hasUnsavedRef.current) return
      revision.current=data.updatedAt??null
      draftKey.current=SETTINGS_DRAFT_KEY+':'+userId
      const base=Object.fromEntries(sections.map(k=>[k,{...initial.current[k],...data[k]}]))
      if(registry?.defaults) base.docs.defaultTemplateIds=registry.defaults
      const snapshot=JSON.stringify(base)
      let restored=false
      if(!hydratedRef.current) {
        try {
          sessionStorage.removeItem(SETTINGS_DRAFT_KEY)
          const draft=JSON.parse(sessionStorage.getItem(draftKey.current)||'null')
          if(draft?.values && draft.revision===revision.current) {
            const safe=safeSettings(draft.values)
            for(const k of sections) Object.assign(base[k],safe[k])
            restored=JSON.stringify(base)!==snapshot
          } else sessionStorage.removeItem(draftKey.current)
        } catch { /* Optional tab storage may be disabled. */ }
      }
      baselineSnapshotRef.current=snapshot
      hasUnsavedRef.current=restored
      setHasUnsavedChanges(restored)
      applySettingsBundle({...data,...base},{markBaseline:!restored})
      hydratedRef.current=true
    } catch(err) {
      if(requestId===loadId.current) setLoadError(err instanceof Error?err.message:'Settings unavailable.')
    } finally {
      if(requestId===loadId.current) setLoading(false)
    }
  }

  const fetchDriveConnection = async (overrideToken?: string) => {
    setLoadingDriveConn(true)
    try {
      const token = overrideToken || (await supabase.auth.getSession()).data.session?.access_token
      if (!token) {
        setDriveConn({ connected: false })
        return
      }
      const res = await fetch('/api/storage/google/connection', {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}` },
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok && data.connected) {
        setDriveConn(data)
      } else {
        setDriveConn({ connected: false })
      }
    } catch {
      setDriveConn({ connected: false })
    } finally {
      setLoadingDriveConn(false)
    }
  }

  const handleConnectGoogleDrive = async () => {
    if (hasUnsavedChanges) return toast({ title: 'Save or discard your changes before connecting Google.' })
    setActioningDriveConn(true)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const token = session?.access_token || ''
      const res = await fetch('/api/storage/google/auth-url?returnTo=settings', {
        headers: { Authorization: `Bearer ${token}` },
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok && data.url) {
        window.location.assign(data.url)
      } else {
        toast({ title: 'Connection Failed', description: data.error || 'Failed to start Google Drive OAuth', variant: 'destructive' })
      }
    } catch (err: any) {
      toast({ title: 'Connection Failed', description: err?.message || 'OAuth error', variant: 'destructive' })
    } finally {
      setActioningDriveConn(false)
    }
  }

  const handleDisconnectGoogleDrive = async () => {
    setActioningDriveConn(true)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const token = session?.access_token || ''
      const res = await fetch('/api/storage/google/connection', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      })
      if (res.ok) {
        setDriveConn({ connected: false })
        try { localStorage.setItem('netgain-drive-connection-changed', String(Date.now())) } catch { /* the files view also rechecks on focus */ }
        toast({ title: 'Google Drive Disconnected', description: 'Google Drive account unlinked from Storage Providers.' })
      } else {
        const data = await res.json().catch(() => ({}))
        toast({ title: 'Disconnection Failed', description: data.error || 'Could not disconnect Google Drive', variant: 'destructive' })
      }
    } catch (err: any) {
      toast({ title: 'Disconnection Failed', description: err?.message || 'Disconnect failed', variant: 'destructive' })
    } finally {
      setActioningDriveConn(false)
    }
  }

  // Load saved settings on mount (and retry once if auth session finishes hydrating slightly later)
  useEffect(() => {
    let active = true
    queueMicrotask(() => {
      if (!active) return
      void loadSettings()
      void refreshWhatsAppEdgeStatus(true)
      void fetchDriveConnection()
    })
    let authTimer: ReturnType<typeof setTimeout> | undefined
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event !== 'SIGNED_IN' || !session?.access_token) return
      clearTimeout(authTimer)
      // Leave the auth callback before starting any reads that may need its session lock.
      authTimer = setTimeout(() => {
        if (!active || authedLoadDoneRef.current) return
        setLoading(true)
        void loadSettings(session.access_token)
        void refreshWhatsAppEdgeStatus(true)
        void fetchDriveConnection(session.access_token)
      }, 0)
    })
    return () => {
      active = false
      clearTimeout(authTimer)
      loadId.current++
      auditLoadId.current++
      subscription?.unsubscribe()
    }
  }, [])

  // Handle URL params from Google OAuth redirect
  useEffect(() => {
    const connected = searchParams.get('connected')
    const error = searchParams.get('error')
    const tab = searchParams.get('tab')

    if (tab === 'comms' || tab === 'storage' || connected === 'google' || (tab === 'storage' && connected === 'true') || error) {
      let active = true
      queueMicrotask(() => {
        if (!active) return
        if (tab === 'comms') {
          setDefaultTab('comms')
          if(error && error!=='google_oauth_not_configured') {
            toast({title:'Calendar connection incomplete',description:error==='cancelled'?'Sign-in was canceled.':'Start the connection again from Settings.',variant:'destructive'})
            window.history.replaceState({},'', '/settings?tab=comms')
          }
        } else if (tab === 'storage') {
          setDefaultTab('storage')
        }
        if (connected === 'google') {
          invalidateCache('admin_settings_bundle')
          authedLoadDoneRef.current = false
          void loadSettings()
          toast({ title: '✅ Google Calendar Connected!', description: 'Your Google account has been successfully linked.' })
          window.history.replaceState({}, '', '/settings?tab=comms')
        } else if (tab === 'storage' && connected === 'true') {
          void fetchDriveConnection()
          setStorage(s => ({ ...s, enableGoogleDrive: true }))
          invalidateCache('admin_settings_bundle')
          toast({ title: '✅ Google Drive Connected!', description: 'Project workspaces will now connect to Google Drive automatically.' })
          window.history.replaceState({}, '', '/settings?tab=storage')
        }
        if (error === 'google_oauth_not_configured' && tab !== 'storage') {
          toast({
            title: '⚠️ Google OAuth Not Configured',
            description: 'Please add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to your environment variables.',
            variant: 'destructive'
          })
          window.history.replaceState({}, '', '/settings?tab=comms')
        } else if (tab === 'storage' && error) {
          toast({
            title: 'Google Drive Connection Failed',
            description: getGoogleDriveErrorMessage(error),
            variant: 'destructive'
          })
          window.history.replaceState({}, '', '/settings?tab=storage')
        }
      })
      return () => { active = false }
    }
  }, [searchParams])

  const handleTestConnection = async (channel: 'email' | 'whatsapp' | 'sms' | 'payment') => {
    setTestingChannel(channel)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const token = session?.access_token

      const headers: Record<string, string> = { 'Content-Type': 'application/json' }
      if (token) {
        headers['Authorization'] = `Bearer ${token}`
      }

      let provider = ''
      let credentials: Record<string, any> = {}

      if (channel === 'email') {
        provider = comm.emailProvider || 'smtp'
        if (provider === 'smtp') {
          credentials = {
            smtpHost: comm.smtpHost,
            smtpPort: comm.smtpPort,
            smtpUser: comm.smtpUser,
            smtpPass: comm.smtpPass
          }
        } else if (provider === 'resend') {
          credentials = { resendApiKey: comm.resendApiKey }
        } else if (provider === 'sendgrid') {
          credentials = { sendgridApiKey: comm.sendgridApiKey }
        }
      } else if (channel === 'whatsapp') {
        provider = comm.waProvider || 'meta'
        if (provider === 'meta') {
          try {
            const edgeResult = await testWhatsAppEdgeConnection()
            await refreshWhatsAppEdgeStatus(true)
            if (edgeResult?.ok) {
              toast({ title: '✅ WhatsApp Cloud API Connected!', description: edgeResult.message })
            } else {
              toast({ title: '❌ WhatsApp Connection Failed', description: edgeResult?.error || 'Connection test failed', variant: 'destructive' })
            }
            return
          } catch (edgeErr: any) {
            await refreshWhatsAppEdgeStatus(false)
            // Fall back to legacy DB test only if Edge Function is not deployed and user provided legacy credentials
            if (edgeErr?.code === 'EDGE_NOT_DEPLOYED' && comm.waToken && comm.waPhoneId) {
              credentials = {
                waToken: comm.waToken,
                waPhoneId: comm.waPhoneId
              }
            } else {
              toast({ title: '❌ WhatsApp Connection Failed', description: edgeErr?.message || 'Unable to verify Meta Cloud API connection', variant: 'destructive' })
              return
            }
          }
        } else if (provider === 'twilio') {
          credentials = {
            twilioWaSid: comm.twilioWaSid,
            twilioWaToken: comm.twilioWaToken,
            twilioWaPhoneNumber: (comm as any).twilioWaPhoneNumber
          }
        }
      } else if (channel === 'sms') {
        provider = (comm.smsProvider || 'MSG91').toLowerCase()
        if (provider === 'twilio') {
          credentials = {
            twilioAccountSid: comm.twilioAccountSid,
            twilioAuthToken: comm.twilioAuthToken
          }
        } else if (provider === 'msg91') {
          credentials = { msg91Authkey: comm.msg91Authkey }
        } else if (provider === 'textlocal') {
          credentials = { textlocalApiKey: comm.textlocalApiKey }
        }
      } else if (channel === 'payment') {
        provider = 'razorpay'
        credentials = {
          razorpayKeyId: payment.razorpayKeyId, razorpayMode:payment.razorpayMode,
          razorpaySecretKey: payment.razorpaySecretKey,
        }
      }

      const res = await fetch('/api/settings/test-connection', {
        method: 'POST',
        headers,
        body: JSON.stringify({ channel, provider, credentials })
      })

      const data = await res.json()
      if (data.success) {

        toast({
          title: 'Connection verified. Save to apply changes.',
          description: data.message,
        })
      } else {
        toast({ title: '❌ Connection Failed', description: data.error, variant: 'destructive' })
      }
    } catch (err: any) {
      toast({ title: 'Error testing connection', description: err.message, variant: 'destructive' })
    } finally {
      setTestingChannel(null)
    }
  }

  const handleDisconnectGoogle = async () => {
    setDisconnecting(true)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const token = session?.access_token

      const headers: Record<string, string> = { 'Content-Type': 'application/json' }
      if (token) {
        headers['Authorization'] = `Bearer ${token}`
      }

      const res = await fetch('/api/google/disconnect', { method: 'POST', headers })
      if (res.ok) {
        const result=await res.json()
        revision.current=result.updatedAt
        setIsGoogleConnected(false)
        setGoogleEmail(null)
        invalidateCache('admin_settings_bundle')
        toast({ title: 'Disconnected', description: 'Google Calendar has been disconnected.' })
      } else {
        const err = await res.json()
        throw new Error(err.error || 'Failed to disconnect')
      }
    } catch (err: any) {
      toast({ title: 'Error disconnecting Google', description: err.message, variant: 'destructive' })
    } finally {
      setDisconnecting(false)
    }
  }

  const persistSettings = async (options?: { silentToast?: boolean }): Promise<boolean> => {
    const problem=settingsError({company,docs,storage,payment,ai})
    if(problem || !authedLoadDoneRef.current) {
      toast({title:'Check workspace settings',description:problem||'Reload settings before saving.',variant:'destructive'})
      return false
    }
    setSaving(true)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const token = session?.access_token

      const headers: Record<string, string> = { 'Content-Type': 'application/json' }
      if (token) {
        headers['Authorization'] = `Bearer ${token}`
      }

      const defaults=(docs as any).defaultTemplateIds||{}
      const prior=JSON.parse(baselineSnapshotRef.current||'{}')?.docs?.defaultTemplateIds||{}
      const changedDefaults=Object.fromEntries(Object.entries(defaults).filter(([category,id])=>id!==prior[category]))
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers,
        body: JSON.stringify({ company, founder, bank, comm, ai, docs, payment, storage, changedDefaults, expectedRevision:revision.current }),
      })
      const savedData = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(savedData?.error || 'Save failed')

      // Sync masked credentials & update cache immediately so returning to Settings keeps everything intact
      if (savedData && savedData.comm) {
        applySettingsBundle(savedData, { markBaseline: true })
        revision.current=savedData.updatedAt
        invalidateCache('admin_settings_bundle')
      } else {
        baselineSnapshotRef.current = JSON.stringify({ company, founder, bank, comm, ai, docs, payment, storage })
        invalidateCache('admin_settings_bundle')
      }
      setRevealedSecrets({})
      setShowKey({})
      invalidateSharedSettingsCache()

      if (typeof window !== 'undefined') {
        try { sessionStorage.removeItem(draftKey.current) } catch { /* ignore */ }
      }

      if (savedData.activity) setAuditLogs(prev=>[savedData.activity,...prev].slice(0,500))
      if (savedData.warning) toast({title:'Settings saved with a warning',description:savedData.warning,variant:'destructive'})

      window.dispatchEvent(new CustomEvent('company-settings-updated', { 
        detail: { ...company, storage }
      }))

      invalidateCache('company_settings_shared')
      invalidateCache('invoices')
      invalidateCache('quotations')
      invalidateCache('sows')
      invalidateCache('agreements')
      invalidateCache('vault')
      invalidateCacheByPrefix('projects')
      invalidateCacheByPrefix('doc_templates_')
      hasUnsavedRef.current = false
      setSaved(true)
      setHasUnsavedChanges(false)
      if (!options?.silentToast && !savedData.warning) {
        toast({ title: '✅ Settings Saved!', description: 'Updated workspace settings and defaults for new documents.' })
      }
      setTimeout(() => setSaved(false), 3000)
      return true
    } catch (err: any) {
      if (!options?.silentToast) {
        toast({ title: 'Error saving settings', description: err.message, variant: 'destructive' })
      }
      return false
    } finally {
      setSaving(false)
    }
  }

  const handleSave = async () => {
    await persistSettings({ silentToast: false })
  }

  const handleDiscardDraft = () => {
    if (typeof window !== 'undefined') {
      try { sessionStorage.removeItem(draftKey.current) } catch { /* ignore */ }
    }
    hasUnsavedRef.current = false
    setHasUnsavedChanges(false)
    authedLoadDoneRef.current = false
    setLoading(true)
    setShowKey({})
    setRevealedSecrets({})
    void loadSettings()
  }

  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [hasUnsavedChanges])

  if (loading) return <PageLoadState label="workspace settings" />

  if (loadError) return <Card className="p-6 space-y-3"><p role="alert">{loadError}</p><Button onClick={()=>{setLoading(true);void loadSettings()}}>Retry</Button></Card>
  const visibleLogs=filterAudit(auditLogs,auditSearch,auditFilter)
  const settingsGroups = [
    {
      group: 'General',
      items: [
        { id: 'company', label: 'Company', icon: Building2 },
        { id: 'founder', label: 'Founder', icon: User },
        { id: 'branding', label: 'Branding', icon: Sparkles },
      ],
    },
    {
      group: 'Billing & Documents',
      items: [
        { id: 'bank', label: 'Banking', icon: CreditCard },
        { id: 'payment', label: 'Payment Gateway', icon: CreditCard },
        { id: 'docs', label: 'Documents & Billing', icon: FileText },
        { id: 'templates', label: 'Document Templates', icon: Layers },
      ],
    },
    {
      group: 'Integrations',
      items: [
        { id: 'comms', label: 'Communications', icon: MessageSquare },
        { id: 'ai', label: 'AI Engine', icon: Cpu },
        { id: 'storage', label: 'Storage Providers', icon: HardDrive },
      ],
    },
    {
      group: 'System',
      items: [
        { id: 'security', label: 'Security & Backup', icon: Shield },
        { id: 'notifications', label: 'Notifications', icon: Bell },
        { id: 'audit', label: 'Audit Logs', icon: History },
      ],
    },
  ]

  return (
    <div className="space-y-6 max-w-6xl">
      <PageHeader
        title="Settings"
        description="Configure company details, banking, integrations, and AI. All PDFs use these settings."
        breadcrumbs={[
          { label: 'Administration' },
          { label: 'Settings' }
        ]}
        secondaryActions={
          hasUnsavedChanges ? (
            <div className="inline-flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-500/10 border border-amber-500/25 text-xs font-medium text-amber-700 dark:text-amber-400">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                Unsaved changes
              </span>
              <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={handleDiscardDraft} className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground">
                Discard
              </Button>
            </div>
          ) : undefined
        }
        primaryAction={{
          label: saving ? 'Saving...' : saved ? 'Saved!' : 'Save All Settings',
          onClick: handleSave,
          icon: saved ? CheckCircle2 : Save,
          variant: saved ? 'secondary' : 'gold',
          disabled: saving
        }}
      />

      <div className="text-xs text-muted-foreground bg-card border border-border rounded-xl px-4 py-3 flex items-center gap-2">
        <FileText className="h-4 w-4 text-primary shrink-0" />
        <span>
          <span className="font-semibold text-foreground">PDF Integration:</span> Company name, phone, email, and GST filled here are automatically printed on every PDF document (Quotations, Invoices, SOW, Agreements, etc.).
        </span>
      </div>

      <Tabs
        value={settingsGroups.some(g=>g.items.some(t=>t.id===defaultTab))?defaultTab:'company'}
        onValueChange={setDefaultTab}
        inert={saving || undefined}
        className="flex flex-col lg:flex-row gap-6 items-start"
      >
        {/* Secondary Vertical Settings Navigation */}
        <aside className="w-full lg:w-60 shrink-0 lg:sticky lg:top-2 lg:self-start lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto no-scrollbar">
          <nav aria-label="Settings sections" className="rounded-xl border border-border bg-card p-2 space-y-4">
            {settingsGroups.map(group => (
              <div key={group.group} className="space-y-1">
                <p className="px-2.5 pt-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {group.group}
                </p>
                <div className="flex lg:flex-col h-auto w-full gap-0.5 overflow-x-auto no-scrollbar justify-start">
                  {group.items.map(item => {
                    const isActive = defaultTab === item.id
                    return (
                      <Button
                        key={item.id}
                        type="button"
                        variant="ghost"
                        onClick={() => {setDefaultTab(item.id);window.history.replaceState(null,"","/settings?tab="+item.id)}}
                        className={cn(
                          'w-auto lg:w-full justify-start gap-2 px-2.5 py-2 h-auto text-xs font-medium rounded-lg shadow-none shrink-0',
                          isActive
                            ? 'bg-primary text-primary-foreground font-semibold hover:bg-primary/90 hover:text-primary-foreground'
                            : 'hover:bg-accent/60 hover:text-foreground text-muted-foreground'
                        )}
                      >
                        <item.icon className="h-3.5 w-3.5 shrink-0" />
                        <span>{item.label}</span>
                      </Button>
                    )
                  })}
                </div>
              </div>
            ))}
          </nav>
        </aside>

        <div className="flex-1 min-w-0 w-full">

        {/* ── COMPANY ────────────────────────────────── */}
        <TabsContent value="company">
          <Card>
            <CardHeader><CardTitle className="text-sm flex items-center gap-2"><Building2 className="h-4 w-4 text-gold" />Company Information</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <FieldRow label="Company Name" hint="Appears on all PDF documents">
                <Input value={company.name} onChange={e => setCompany({ ...company, name: e.target.value })} placeholder="Netgain Studio" />
              </FieldRow>
              <Separator />
              <FieldRow label="Business Email" hint="Shown in PDF footer">
                <Input type="email" value={company.email} onChange={e => setCompany({ ...company, email: e.target.value })} placeholder="hello@netgain.studio" />
              </FieldRow>
              <FieldRow label="Phone / WhatsApp" hint="Shown in PDF footer">
                <Input value={company.phone} onChange={e => setCompany({ ...company, phone: e.target.value })} placeholder="9347102347 | 9392469669" />
              </FieldRow>
              <FieldRow label="Website">
                <Input value={company.website} onChange={e => setCompany({ ...company, website: e.target.value })} placeholder="netgain.studio" />
              </FieldRow>
              <FieldRow label="Cal.com Booking URL" hint="Shown in the client portal so clients can book meetings directly">
                <Input value={company.calBookingUrl || ''} onChange={e => setCompany({ ...company, calBookingUrl: e.target.value })} placeholder="https://cal.com/your-handle/consultation" />
              </FieldRow>
              <Separator />
              <FieldRow label="GST Number" hint="Printed on invoices & quotations">
                <Input value={company.gst} onChange={e => setCompany({ ...company, gst: e.target.value })} placeholder="36AABCN1234D1Z1" />
              </FieldRow>
              <FieldRow label="PAN Number">
                <Input value={company.pan} onChange={e => setCompany({ ...company, pan: e.target.value })} placeholder="AABCN1234D" />
              </FieldRow>
              <Separator />
              <FieldRow label="Full Address" hint="Shown on formal documents">
                <Textarea className="resize-none h-16" value={company.address} onChange={e => setCompany({ ...company, address: e.target.value })} placeholder="Street, City, State — PIN" />
              </FieldRow>
              <Separator />
                  <div className="space-y-4">
                    <h3 className="text-sm font-semibold text-card-foreground">Company Visuals & Documents</h3>
                    <ImageUploader label="Company Logo" field="logo" stateObj={company} setStateObj={setCompany} toast={toast} />
                    <ImageUploader label="Company Stamp" field="stamp" stateObj={company} setStateObj={setCompany} toast={toast} />
                    <ImageUploader label="Authorized Signature" field="signature" stateObj={company} setStateObj={setCompany} toast={toast} />
                    
                    <FieldRow label="Display Signature On" hint="Select which documents should automatically include the company's authorized signature.">
                      <div className="grid grid-cols-2 gap-4">
                        <div className="flex items-center space-x-2">
                          <Checkbox id="sigQuotation" checked={company.sigQuotation} onCheckedChange={(c) => setCompany(prev => ({ ...prev, sigQuotation: !!c }))} />
                          <Label htmlFor="sigQuotation" className="text-sm cursor-pointer">Quotations</Label>
                        </div>
                        <div className="flex items-center space-x-2">
                          <Checkbox id="sigInvoice" checked={company.sigInvoice} onCheckedChange={(c) => setCompany(prev => ({ ...prev, sigInvoice: !!c }))} />
                          <Label htmlFor="sigInvoice" className="text-sm cursor-pointer">Invoices</Label>
                        </div>
                        <div className="flex items-center space-x-2">
                          <Checkbox id="sigSow" checked={company.sigSow} onCheckedChange={(c) => setCompany(prev => ({ ...prev, sigSow: !!c }))} />
                          <Label htmlFor="sigSow" className="text-sm cursor-pointer">Scopes of Work (SOW)</Label>
                        </div>
                        <div className="flex items-center space-x-2">
                          <Checkbox id="sigAgreement" checked={company.sigAgreement} onCheckedChange={(c) => setCompany(prev => ({ ...prev, sigAgreement: !!c }))} />
                          <Label htmlFor="sigAgreement" className="text-sm cursor-pointer">Agreements</Label>
                        </div>
                      </div>
                    </FieldRow>
                    <Separator />
                    <FieldRow label="CRM Business Types" hint="Manage industry segments used when adding CRM leads & clients">
                      <Button asChild variant="outline" size="sm" className="text-xs">
                        <NextLink href="/crm/business-types">Manage Business Types</NextLink>
                      </Button>
                    </FieldRow>
                  </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── FOUNDER ────────────────────────────────── */}
        <TabsContent value="founder">
          <Card>
            <CardHeader><CardTitle className="text-sm flex items-center gap-2"><User className="h-4 w-4 text-gold" />Founder Information</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <FieldRow label="Full Name"><Input value={founder.name} onChange={e => setFounder({ ...founder, name: e.target.value })} /></FieldRow>
              <FieldRow label="Designation"><Input value={founder.designation} onChange={e => setFounder({ ...founder, designation: e.target.value })} /></FieldRow>
              <FieldRow label="Email"><Input type="email" value={founder.email} onChange={e => setFounder({ ...founder, email: e.target.value })} /></FieldRow>
              <FieldRow label="Phone"><Input value={founder.phone} onChange={e => setFounder({ ...founder, phone: e.target.value })} /></FieldRow>
              <Separator />
              <ImageUploader label="Personal Signature" field="signature" stateObj={founder} setStateObj={setFounder} toast={toast} />
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── BANKING ────────────────────────────────── */}
        <TabsContent value="bank">
          <Card>
            <CardHeader><CardTitle className="text-sm flex items-center gap-2"><CreditCard className="h-4 w-4 text-gold" />Banking & Payment Details</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <p className="text-xs text-muted-foreground bg-muted/40 rounded-lg p-3">These details are printed on Invoice PDFs under the Payment Instructions section.</p>
              <FieldRow label="Account Name"><Input value={bank.accountName} onChange={e => setBank({ ...bank, accountName: e.target.value })} /></FieldRow>
              <FieldRow label="Account Number"><Input value={bank.accountNumber} onChange={e => setBank({ ...bank, accountNumber: e.target.value })} placeholder="1234567890123" /></FieldRow>
              <FieldRow label="IFSC Code"><Input value={bank.ifsc} onChange={e => setBank({ ...bank, ifsc: e.target.value })} placeholder="HDFC0001234" /></FieldRow>
              <FieldRow label="Bank Name"><Input value={bank.bank} onChange={e => setBank({ ...bank, bank: e.target.value })} /></FieldRow>
              <Separator />
              <FieldRow label="UPI ID"><Input value={bank.upiId} onChange={e => setBank({ ...bank, upiId: e.target.value })} placeholder="netgain@hdfc" /></FieldRow>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── DOCUMENTS ──────────────────────────────── */}
        <TabsContent value="docs">
          <Card className="mb-6">
            <CardHeader><CardTitle className="text-sm flex items-center gap-2"><FileText className="h-4 w-4 text-gold" />Document Templates</CardTitle></CardHeader>
            <CardContent>
              <p className="text-xs text-muted-foreground mb-4">Choose a saved default design for each document type. Staff can still change the design for an individual document.</p>
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
                {(['Quotation', 'Invoice', 'SOW', 'Agreement'] as const).map(category => (
                  <div key={category} className="rounded-xl border border-border/70 bg-muted/10 p-4 space-y-3">
                    <Label className="text-xs font-semibold uppercase tracking-wide text-gold">{category === 'SOW' ? 'Scope of Work' : category}</Label>
                    <TemplateSelector
                      category={category}
                      value={(docs as any).defaultTemplateIds?.[category] || 'modern'}
                      onChange={id => setDocs(prev=>({ ...prev, defaultTemplateIds: { ...((prev as any).defaultTemplateIds || {}), [category]: id } }))}
                    />
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-sm flex items-center gap-2"><FileText className="h-4 w-4 text-gold" />Document Policies & Terms</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <p className="text-xs text-muted-foreground bg-muted/40 rounded-lg p-3">Configure standard clauses, terms, and conditions that will automatically appear at the bottom of generated PDFs (Quotations, Agreements, Invoices).</p>
              <FieldRow label="Brand Tagline" hint="Shown with the company name on branded documents">
                <Input value={docs.tagline} onChange={e => setDocs({ ...docs, tagline: e.target.value })} placeholder="Your Growth Partner, Powered by AI" />
              </FieldRow>
              <FieldRow label="Quotation Validity" hint="In Days">
                <div className="flex items-center gap-2">
                  <Input className="w-24" type="number" value={docs.quotationValidity} onChange={e => setDocs({ ...docs, quotationValidity: e.target.value })} placeholder="14" />
                  <span className="text-sm text-muted-foreground">Days</span>
                </div>
              </FieldRow>
              <Separator />
              <FieldRow label="One-Time Payment Terms">
                <Textarea className="resize-none" rows={2} value={docs.paymentTermsOneTime} onChange={e => setDocs({ ...docs, paymentTermsOneTime: e.target.value })} placeholder="50% advance to begin, 50% balance on final delivery" />
              </FieldRow>
              <FieldRow label="Monthly Payment Terms">
                <Textarea className="resize-none" rows={2} value={docs.paymentTermsMonthly} onChange={e => setDocs({ ...docs, paymentTermsMonthly: e.target.value })} placeholder="Full monthly fee payable in advance each cycle" />
              </FieldRow>
              <FieldRow label="GST Rate" hint="Leave blank or 0 to disable GST">
                <div className="flex items-center gap-2">
                  <Input className="w-24" type="number" min="0" max="28" value={docs.gstRate} onChange={e => setDocs({ ...docs, gstRate: e.target.value })} placeholder="0" />
                  <span className="text-sm text-muted-foreground">%</span>
                </div>
              </FieldRow>
              <FieldRow label="TDS Rate" hint="Reference rate for invoice estimates. It does not reduce the payment due.">
                <div className="flex items-center gap-2">
                  <Input className="w-24" type="number" value={docs.taxRateTDS ?? '10'} onChange={e => setDocs({ ...docs, taxRateTDS: e.target.value })} placeholder="10" />
                  <span className="text-sm text-muted-foreground">%</span>
                </div>
              </FieldRow>
              <Separator />
              <div className="space-y-4 pb-2 border-b border-border/40">
                <div>
                  <Label className="text-sm font-semibold text-gold">Document Numbering Prefixes</Label>
                  <p className="text-[11px] text-muted-foreground mt-0.5 font-normal">Configure prefixes for generating invoice, quotation, agreement, and SOW references.</p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">Quotation Prefix</Label>
                    <Input value={(docs as any).quotationPrefix ?? 'QT-'} onChange={e => setDocs({ ...docs, quotationPrefix: e.target.value })} placeholder="QT-" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">Invoice Prefix</Label>
                    <Input value={(docs as any).invoicePrefix ?? 'INV-'} onChange={e => setDocs({ ...docs, invoicePrefix: e.target.value })} placeholder="INV-" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">SOW Prefix</Label>
                    <Input value={(docs as any).sowPrefix ?? 'SOW-'} onChange={e => setDocs({ ...docs, sowPrefix: e.target.value })} placeholder="SOW-" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">Agreement Prefix</Label>
                    <Input value={(docs as any).agreementPrefix ?? 'AGR-'} onChange={e => setDocs({ ...docs, agreementPrefix: e.target.value })} placeholder="AGR-" />
                  </div>
                </div>
              </div>
              <Separator />
              <FieldRow label="Agreement Payment Schedule" hint="One schedule point per line. Used in Agreements.">
                <Textarea className="min-h-24" value={docs.paymentSchedule} onChange={e => setDocs({ ...docs, paymentSchedule: e.target.value })} placeholder="- 50% advance payment to commence work&#10;- Remaining balance due upon project completion / monthly for retainers&#10;- All amounts are exclusive of applicable GST" />
              </FieldRow>
              <Separator />
              <div className="space-y-4">
                <div>
                  <Label className="text-base font-semibold text-gold">Default Scope of Work</Label>
                  <p className="text-xs text-muted-foreground mt-1">These values prefill new SOWs and can be changed on each document.</p>
                </div>
                <FieldRow label="Default Timeline"><Input value={(docs as any).sowTimeline || ''} onChange={e => setDocs({ ...docs, sowTimeline: e.target.value })} placeholder="As agreed in the approved project plan" /></FieldRow>
                <FieldRow label="Default Objectives"><Textarea rows={2} value={(docs as any).sowObjectives || ''} onChange={e => setDocs({ ...docs, sowObjectives: e.target.value })} /></FieldRow>
                <FieldRow label="Default Deliverables"><Textarea rows={3} value={(docs as any).sowDeliverables || ''} onChange={e => setDocs({ ...docs, sowDeliverables: e.target.value })} placeholder="One deliverable per line" /></FieldRow>
                <FieldRow label="Default Exclusions"><Textarea rows={2} value={(docs as any).sowExclusions || ''} onChange={e => setDocs({ ...docs, sowExclusions: e.target.value })} /></FieldRow>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <FieldRow label="Revision Policy"><Textarea rows={2} value={(docs as any).sowRevisions || ''} onChange={e => setDocs({ ...docs, sowRevisions: e.target.value })} /></FieldRow>
                  {Object.entries({sowClientResponsibilities:'Client responsibilities',sowStudioResponsibilities:'Netgain responsibilities',sowChanges:'Change requests',sowHandover:'Handover'}).map(([key,label]) =>
                    <FieldRow key={key} label={label}><Textarea rows={2} value={(docs as any)[key] || ''} onChange={e=>setDocs({...docs,[key]:e.target.value})}/></FieldRow>
                  )}
                  <FieldRow label="Confidentiality"><Textarea rows={2} value={(docs as any).sowConfidentiality || ''} onChange={e => setDocs({ ...docs, sowConfidentiality: e.target.value })} /></FieldRow>
                </div>
                <FieldRow label="Jurisdiction"><Input value={(docs as any).sowJurisdiction || ''} onChange={e => setDocs({ ...docs, sowJurisdiction: e.target.value })} /></FieldRow>
              </div>
              <Separator />
              <div className="space-y-4">
                <div>
                  <Label className="text-base font-semibold text-gold">Default Agreement Clauses</Label>
                  <p className="text-xs text-muted-foreground mt-1">Defaults fill new agreements. Edit them for each client or project as needed.</p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <FieldRow label="Duration"><Input value={(docs as any).agreementDuration || ''} onChange={e => setDocs({ ...docs, agreementDuration: e.target.value })} placeholder="Optional" /></FieldRow>
                  <FieldRow label="Governing Jurisdiction"><Input value={(docs as any).agreementJurisdiction || ''} onChange={e => setDocs({ ...docs, agreementJurisdiction: e.target.value })} /></FieldRow>
                </div>
                <FieldRow label="Payment Obligations"><Textarea rows={2} value={(docs as any).agreementPaymentTerms || ''} onChange={e => setDocs({ ...docs, agreementPaymentTerms: e.target.value })} /></FieldRow>
                <FieldRow label="Confidentiality"><Textarea rows={2} value={(docs as any).agreementConfidentiality || ''} onChange={e => setDocs({ ...docs, agreementConfidentiality: e.target.value })} /></FieldRow>
                <FieldRow label="Intellectual Property"><Textarea rows={2} value={(docs as any).agreementIp || ''} onChange={e => setDocs({ ...docs, agreementIp: e.target.value })} /></FieldRow>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <FieldRow label="Liability"><Textarea rows={2} value={(docs as any).agreementLiability || ''} onChange={e => setDocs({ ...docs, agreementLiability: e.target.value })} placeholder="Optional clause" /></FieldRow>
                  <FieldRow label="Changes and Revisions"><Textarea rows={2} value={(docs as any).agreementRevisions || ''} onChange={e => setDocs({ ...docs, agreementRevisions: e.target.value })} /></FieldRow>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <FieldRow label="Dispute Resolution"><Textarea rows={2} value={(docs as any).agreementDisputeResolution || ''} onChange={e => setDocs({ ...docs, agreementDisputeResolution: e.target.value })} /></FieldRow>
                  <FieldRow label="Cancellation"><Textarea rows={2} value={(docs as any).agreementCancellation || ''} onChange={e => setDocs({ ...docs, agreementCancellation: e.target.value })} /></FieldRow>
                </div>
              </div>
              <Separator />
              <FieldRow label="Additional Custom Terms" hint="One term per line. These will appear as bullet points.">
                <Textarea className="min-h-32" value={docs.extraTerms} onChange={e => setDocs({ ...docs, extraTerms: e.target.value })} placeholder="Intellectual property will be transferred upon final payment.&#10;Support covers bug fixes for 30 days post-launch." />
              </FieldRow>
              <Separator />
              <div className="space-y-4">
                <div>
                  <Label className="text-base font-semibold text-gold">Invoice PDF Template Config</Label>
                  <p className="text-xs text-muted-foreground mt-1">Configure the custom content rendered specifically on Invoice PDFs.</p>
                </div>
                <FieldRow label="Invoice Terms & Conditions" hint="One term per line. Replaces default payment policy.">
                  <Textarea className="min-h-24" value={(docs as any).invoiceTerms || ''} onChange={e => setDocs({ ...docs, invoiceTerms: e.target.value })} placeholder="Payment is due within 10 days..." />
                </FieldRow>
                <FieldRow label="Default Invoice Notes" hint="Pre-filled when creating new invoices.">
                  <Textarea className="resize-none h-16" value={(docs as any).invoiceNotes || ''} onChange={e => setDocs({ ...docs, invoiceNotes: e.target.value })} placeholder="Thank you for your business!" />
                </FieldRow>
                <FieldRow label="Payment Instructions" hint="E.g. banking instructions, UPI details.">
                  <Textarea className="resize-none h-16" value={(docs as any).invoicePaymentInstructions || ''} onChange={e => setDocs({ ...docs, invoicePaymentInstructions: e.target.value })} placeholder="Please transfer the payment to our bank account..." />
                </FieldRow>
                <FieldRow label="Invoice Footer Override" hint="Appears at the bottom of invoice pages.">
                  <Input value={(docs as any).invoiceFooter || ''} onChange={e => setDocs({ ...docs, invoiceFooter: e.target.value })} placeholder="Netgain Studio | hello@netgain.studio" />
                </FieldRow>
                <FieldRow label="Additional Invoice Text" hint="Optional text block rendered on the invoice.">
                  <Textarea className="min-h-20" value={(docs as any).invoiceAdditionalText || ''} onChange={e => setDocs({ ...docs, invoiceAdditionalText: e.target.value })} placeholder="E.g. GST registration details..." />
                </FieldRow>
              </div>
              <Separator />
              <div className="space-y-4">
                <div>
                  <Label className="text-base font-semibold text-gold">Quotation Payment Schedules</Label>
                  <p className="text-xs text-muted-foreground mt-1">Define the standard payment schedule splits (e.g. 50/50) you can choose from when creating a Quotation. The UI will calculate the amounts automatically.</p>
                </div>
                {docs.paymentSchedules?.map((schedule, sIdx) => (
                  <div key={schedule.id} className="border border-border rounded-lg p-4 bg-muted/10 space-y-3">
                    <div className="flex items-center justify-between">
                      <Input className="font-semibold max-w-[200px] h-8" value={schedule.name} onChange={e => {
                        const newSchedules = structuredClone(docs.paymentSchedules);
                        newSchedules[sIdx].name = e.target.value;
                        setDocs({ ...docs, paymentSchedules: newSchedules });
                      }} placeholder="Schedule Name" />
                      {docs.paymentSchedules.length > 1 && (
                        <Button variant="ghost" size="sm" className="h-8 text-red-400 hover:text-red-400" onClick={() => {
                          const newSchedules = structuredClone(docs.paymentSchedules);
                          newSchedules.splice(sIdx, 1);
                          setDocs({ ...docs, paymentSchedules: newSchedules });
                        }}>Remove</Button>
                      )}
                    </div>
                    <div className="space-y-2">
                      {schedule.points.map((pt: any, pIdx: number) => (
                        <div key={pIdx} className="flex gap-2 items-center">
                          <Input className="h-8" value={pt.label} onChange={e => {
                            const newSchedules = structuredClone(docs.paymentSchedules);
                            newSchedules[sIdx].points[pIdx].label = e.target.value;
                            setDocs({ ...docs, paymentSchedules: newSchedules });
                          }} placeholder="e.g. Advance to begin" />
                          <div className="flex items-center gap-1 shrink-0 w-24">
                            <Input type="number" className="h-8 text-right" value={pt.pct || ''} placeholder="0" onChange={e => {
                              const newSchedules = structuredClone(docs.paymentSchedules);
                              newSchedules[sIdx].points[pIdx].pct = Number(e.target.value);
                              setDocs({ ...docs, paymentSchedules: newSchedules });
                            }} />
                            <span className="text-xs text-muted-foreground">%</span>
                          </div>
                          <Button variant="ghost" size="icon" aria-label="Delete" className="h-8 w-8 text-muted-foreground hover:text-red-400 shrink-0" onClick={() => {
                            const newSchedules = structuredClone(docs.paymentSchedules);
                            newSchedules[sIdx].points.splice(pIdx, 1);
                            setDocs({ ...docs, paymentSchedules: newSchedules });
                          }}><Trash2 className="h-3 w-3" /></Button>
                        </div>
                      ))}
                      <Button variant="outline" size="sm" className="h-7 text-xs border-dashed w-full" onClick={() => {
                        const newSchedules = structuredClone(docs.paymentSchedules);
                        newSchedules[sIdx].points.push({ label: 'New Milestone', pct: 0 });
                        setDocs({ ...docs, paymentSchedules: newSchedules });
                      }}>+ Add Milestone</Button>
                    </div>
                    <div className="text-xs text-right mt-1 text-muted-foreground">
                      Total: <span className={schedule.points.reduce((sum: number, p: any) => sum + Number(p.pct), 0) === 100 ? 'text-emerald-400 font-medium' : 'text-red-400 font-medium'}>
                        {schedule.points.reduce((sum: number, p: any) => sum + Number(p.pct), 0)}%
                      </span>
                    </div>
                  </div>
                ))}
                {(
                  <Button variant="outline" size="sm" className="border-dashed w-full gap-2 text-gold hover:text-gold" onClick={() => {
                    setDocs({
                      ...docs, 
                      paymentSchedules: [...(docs.paymentSchedules || []), { id: String(Date.now()), name: 'New Schedule', points: [{ label: 'Advance', pct: 100 }] }]
                    });
                  }}><Plus className="h-4 w-4" /> Add Payment Schedule</Button>
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── DOCUMENT TEMPLATES ──────────────────────── */}
        <TabsContent value="templates">
          <DocumentTemplatesTab onDefaultChange={(category,id)=>setDocs(prev=>({...prev,defaultTemplateIds:{...(prev as any).defaultTemplateIds,[category]:id}}))} />
        </TabsContent>

        {/* ── COMMUNICATIONS ─────────────────────────── */}
        <TabsContent value="comms">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <MessageSquare className="h-4 w-4 text-gold" />
                  Communication Hub Credentials
                </span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <p className="text-xs text-muted-foreground bg-muted/40 rounded-lg p-3">
                Configure outgoing channels (SMTP/Resend/SendGrid, Meta/Twilio WhatsApp, and SMS) and sync scheduled calendar events.
              </p>

              {/* Email Configuration */}
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-border/60 pb-2">
                  <p className="text-xs font-semibold text-gold"><Mail className="inline-block size-4 shrink-0 align-text-bottom" /> Email Provider</p>
                  <Select
                    value={comm.emailProvider || 'smtp'}
                    onValueChange={(val) => setComm({ ...comm, emailProvider: val })}
                  >
                    <SelectTrigger className="w-40 h-8">
                      <SelectValue placeholder="Select Email" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="smtp">SMTP Relay</SelectItem>
                      <SelectItem value="resend">Resend API</SelectItem>
                      <SelectItem value="sendgrid">SendGrid API</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-3">
                  {/* From Name and From Email apply to all email providers */}
                  <FieldRow label="From Name" hint="Appears in recipient's inbox">
                    <Input
                      placeholder="Netgain Studio"
                      value={(comm as any).fromName || ''}
                      onChange={(e) => setComm({ ...comm, fromName: e.target.value } as any)}
                    />
                  </FieldRow>
                  <FieldRow label="From Email" hint={comm.emailProvider === 'resend' ? "Must be from a verified domain in Resend dashboard" : "Sender email address"}>
                    <Input
                      type="email"
                      placeholder="noreply@yourdomain.com"
                      value={(comm as any).fromEmail || ''}
                      onChange={(e) => setComm({ ...comm, fromEmail: e.target.value } as any)}
                    />
                  </FieldRow>
                  {comm.emailProvider === 'resend' && (
                    <div className="text-[11px] text-amber-400 bg-amber-500/10 rounded-lg p-2.5 border border-amber-500/20">
                      <AlertTriangle className="inline-block size-4 shrink-0 align-text-bottom" /> <strong>Resend:</strong> The &quot;From Email&quot; must use a domain verified in your <a href="https://resend.com/domains" target="_blank" rel="noopener noreferrer" className="underline text-amber-400">Resend dashboard</a>. For testing, use <code>onboarding@resend.dev</code> to send only to your own email.
                    </div>
                  )}
                  {(comm.emailProvider === 'smtp' || !comm.emailProvider) && (
                    <>
                      <FieldRow label="SMTP Host">
                        <Input
                          placeholder="smtp.gmail.com"
                          value={comm.smtpHost || ''}
                          onChange={(e) => setComm({ ...comm, smtpHost: e.target.value })}
                        />
                      </FieldRow>
                      <FieldRow label="SMTP Port" hint="Use 465 for TLS, or 587 or 2525 for STARTTLS.">
                        <Input
                          placeholder="587"
                          value={comm.smtpPort || ''}
                          onChange={(e) => setComm({ ...comm, smtpPort: e.target.value })}
                        />
                      </FieldRow>
                      <FieldRow label="Username / Email">
                        <Input
                          placeholder="noreply@netgain.studio"
                          value={comm.smtpUser || ''}
                          onChange={(e) => setComm({ ...comm, smtpUser: e.target.value })}
                        />
                      </FieldRow>
                      <FieldRow label="App Password">
                        <SecretField
                          id="smtp"
                          value={comm.smtpPass || ''}
                          onChange={(v) => setComm({ ...comm, smtpPass: v })}
                          placeholder="SMTP password / app credential"
                          showKey={showKey}
                          setShowKey={setShowKey}
                          revealedValue={revealedSecrets.smtp}
                          revealing={revealingKey.smtp}
                          onReveal={handleRevealSecret}
                        />
                      </FieldRow>
                    </>
                  )}

                  {comm.emailProvider === 'resend' && (
                    <FieldRow label="Resend API Key">
                      <SecretField
                        id="resend"
                        value={comm.resendApiKey || ''}
                        onChange={(v) => setComm({ ...comm, resendApiKey: v })}
                        placeholder="re_..."
                        showKey={showKey}
                        setShowKey={setShowKey}
                        revealedValue={revealedSecrets.resend}
                        revealing={revealingKey.resend}
                        onReveal={handleRevealSecret}
                      />
                    </FieldRow>
                  )}

                  {comm.emailProvider === 'sendgrid' && (
                    <FieldRow label="SendGrid API Key">
                      <SecretField
                        id="sendgrid"
                        value={comm.sendgridApiKey || ''}
                        onChange={(v) => setComm({ ...comm, sendgridApiKey: v })}
                        placeholder="SG...."
                        showKey={showKey}
                        setShowKey={setShowKey}
                        revealedValue={revealedSecrets.sendgrid}
                        revealing={revealingKey.sendgrid}
                        onReveal={handleRevealSecret}
                      />
                    </FieldRow>
                  )}

                  <div className="flex justify-end pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleTestConnection('email')}
                      disabled={testingChannel === 'email'}
                      className="text-xs h-8"
                    >
                      {testingChannel === 'email' && <Loader2 className="h-3 w-3 animate-spin mr-1.5" />}
                      Test Email Connection
                    </Button>
                  </div>
                </div>
              </div>

              <Separator />

              {/* WhatsApp Configuration */}
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-border/60 pb-2">
                  <p className="text-xs font-semibold text-gold"><MessageCircle className="inline-block size-4 shrink-0 align-text-bottom" /> WhatsApp Provider</p>
                  <Select
                    value={comm.waProvider || 'meta'}
                    onValueChange={(val) => {
                      hasUnsavedRef.current = true
                      setHasUnsavedChanges(true)
                      setComm({ ...comm, waProvider: val })
                    }}
                  >
                    <SelectTrigger className="w-40 h-8">
                      <SelectValue placeholder="Select WhatsApp" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="meta">Meta Cloud API</SelectItem>
                      <SelectItem value="twilio">Twilio WhatsApp</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-3">
                  {(comm.waProvider === 'meta' || !comm.waProvider) && (
                    <div className="space-y-4">
                      {/* Meta Cloud API Secure Edge Function Status */}
                      <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-foreground">Meta Cloud API (Supabase Edge Function)</span>
                            {loadingWaStatus ? (
                              <Badge variant="outline" className="text-[10px] gap-1"><Loader2 className="h-3 w-3 animate-spin" />Checking...</Badge>
                            ) : !waEdgeStatus?.edgeDeployed ? (
                              <Badge variant="destructive" className="text-[10px]">Edge Function Not Deployed</Badge>
                            ) : waEdgeStatus?.phoneProfile ? (
                              <Badge variant="success" className="text-[10px]">Connected</Badge>
                            ) : waEdgeStatus?.secrets?.isReadyToSend ? (
                              <Badge variant="warning" className="text-[10px]">Check Credentials</Badge>
                            ) : (
                              <Badge variant="secondary" className="text-[10px]">Secrets Required</Badge>
                            )}
                          </div>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => refreshWhatsAppEdgeStatus(true)}
                            disabled={loadingWaStatus}
                            className="h-7 px-2 text-xs gap-1"
                          >
                            <RefreshCw className={cn('h-3 w-3', loadingWaStatus && 'animate-spin')} />
                            Refresh
                          </Button>
                        </div>

                        {waEdgeStatus?.connectionError && (
                          <div className="flex items-start gap-2 rounded-lg border border-red-500/25 bg-red-500/10 p-2.5 text-xs text-red-600 dark:text-red-400">
                            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                            <span>{waEdgeStatus.connectionError}</span>
                          </div>
                        )}
                        {!loadingWaStatus && waEdgeStatus && !waEdgeStatus.edgeDeployed && (
                          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200 space-y-2">
                            <div className="flex items-start gap-2">
                              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                              <div className="space-y-1 min-w-0 flex-1">
                                <p className="font-semibold">
                                  {waEdgeStatus.error || 'Supabase Edge Function "whatsapp-send-message" is not deployed yet.'}
                                </p>
                                <p className="text-[11px] opacity-90">
                                  Meta Cloud API messages & connection tests run through <code className="px-1 py-0.5 rounded bg-black/10 dark:bg-white/10">whatsapp-send-message</code>. Deploy it via CLI or paste <code className="px-1 py-0.5 rounded bg-black/10 dark:bg-white/10">supabase/functions/whatsapp-send-message/index.ts</code> in Supabase Dashboard → Edge Functions → Deploy a new function → Via Editor.
                                </p>
                              </div>
                            </div>
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-md border border-amber-500/25 bg-card/80 px-2.5 py-2">
                              <code className="text-[11px] text-foreground break-all">
                                npx supabase functions deploy whatsapp-send-message --no-verify-jwt --project-ref oizlgmtlzohfljwnxpsk
                              </code>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-7 text-[11px] shrink-0 gap-1"
                                onClick={() => {
                                  navigator.clipboard?.writeText('npx supabase functions deploy whatsapp-send-message --no-verify-jwt --project-ref oizlgmtlzohfljwnxpsk')
                                  toast({ title: 'Deploy command copied' })
                                }}
                              >
                                <Copy className="h-3 w-3" />
                                Copy Command
                              </Button>
                            </div>
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                          <div className="rounded-lg border border-border bg-card p-2.5">
                            <p className="text-[10px] text-muted-foreground">Connected Phone</p>
                            <p className="font-semibold text-foreground mt-0.5 truncate">
                              {waEdgeStatus?.phoneProfile?.displayPhoneNumber || 'Not verified yet'}
                            </p>
                            {waEdgeStatus?.phoneProfile?.verifiedName && (
                              <p className="text-[10px] text-muted-foreground truncate">{waEdgeStatus.phoneProfile.verifiedName}</p>
                            )}
                          </div>
                          <div className="rounded-lg border border-border bg-card p-2.5">
                            <p className="text-[10px] text-muted-foreground">Phone Number ID</p>
                            <p className="font-semibold text-foreground mt-0.5 truncate tabular-nums-lining">
                              {waEdgeStatus?.secrets?.phoneNumberId || 'Not set'}
                            </p>
                            <p className="text-[10px] text-muted-foreground">
                              Quality: {waEdgeStatus?.phoneProfile?.qualityRating || '—'}
                            </p>
                          </div>
                          <div className="rounded-lg border border-border bg-card p-2.5">
                            <p className="text-[10px] text-muted-foreground">WABA ID / Graph API</p>
                            <p className="font-semibold text-foreground mt-0.5 truncate tabular-nums-lining">
                              {waEdgeStatus?.secrets?.businessAccountId || 'Not set'}
                            </p>
                            <p className="text-[10px] text-muted-foreground">
                              Version: {waEdgeStatus?.secrets?.graphApiVersion || 'v21.0'}
                            </p>
                          </div>
                          <div className="rounded-lg border border-border bg-card p-2.5">
                            <p className="text-[10px] text-muted-foreground">Webhook Status</p>
                            <p className="font-semibold text-foreground mt-0.5">
                              {waEdgeStatus?.wabaWebhook?.subscribed
                                ? 'Subscribed'
                                : waEdgeStatus?.secrets?.isWebhookReady
                                  ? 'Secrets Ready'
                                  : 'Pending Secrets'}
                            </p>
                            <p className="text-[10px] text-muted-foreground truncate">
                              {waEdgeStatus?.lastWebhookEvent?.event_timestamp
                                ? `Last event: ${new Date(waEdgeStatus.lastWebhookEvent.event_timestamp).toLocaleDateString('en-IN')}`
                                : 'No webhook events logged yet'}
                            </p>
                          </div>
                        </div>

                        {/* Edge Secrets Checklist (booleans only — never displays tokens/secrets) */}
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] text-muted-foreground mr-1">Supabase Secrets:</span>
                          {[
                            { label: 'WHATSAPP_ACCESS_TOKEN', ok: waEdgeStatus?.secrets?.hasAccessToken },
                            { label: 'WHATSAPP_PHONE_NUMBER_ID', ok: waEdgeStatus?.secrets?.hasPhoneNumberId },
                            { label: 'WHATSAPP_BUSINESS_ACCOUNT_ID', ok: waEdgeStatus?.secrets?.hasBusinessAccountId },
                            { label: 'META_APP_SECRET', ok: waEdgeStatus?.secrets?.hasMetaAppSecret },
                            { label: 'WHATSAPP_VERIFY_TOKEN', ok: waEdgeStatus?.secrets?.hasVerifyToken },
                          ].map((item) => (
                            <Badge
                              key={item.label}
                              variant={item.ok ? 'success' : 'secondary'}
                              className="text-[10px] font-normal"
                            >
                              {item.ok ? '✓' : '○'} {item.label}
                            </Badge>
                          ))}
                        </div>

                        {/* Webhook Callback URL */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2">
                          <div className="min-w-0">
                            <p className="text-[10px] text-muted-foreground">Meta Webhook Callback URL</p>
                            <p className="text-xs font-medium text-foreground truncate">
                              https://oizlgmtlzohfljwnxpsk.supabase.co/functions/v1/whatsapp-webhook
                            </p>
                          </div>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 text-xs shrink-0 gap-1"
                            onClick={() => {
                              navigator.clipboard?.writeText('https://oizlgmtlzohfljwnxpsk.supabase.co/functions/v1/whatsapp-webhook')
                              toast({ title: 'Callback URL copied' })
                            }}
                          >
                            <Copy className="h-3 w-3" />
                            Copy URL
                          </Button>
                        </div>

                        {/* Delivery Overview & Last Request/Error */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                          <div className="rounded-lg border border-border bg-card p-3 space-y-1.5">
                            <p className="text-[11px] font-semibold text-foreground">Delivery Status Overview</p>
                            <div className="flex flex-wrap gap-2 text-[11px]">
                              <span>Queued: <strong>{waEdgeStatus?.deliveryOverview?.queued ?? 0}</strong></span>
                              <span>Sent: <strong>{waEdgeStatus?.deliveryOverview?.sent ?? 0}</strong></span>
                              <span className="text-emerald-600 dark:text-emerald-400">Delivered: <strong>{waEdgeStatus?.deliveryOverview?.delivered ?? 0}</strong></span>
                              <span className="text-blue-600 dark:text-blue-400">Read: <strong>{waEdgeStatus?.deliveryOverview?.read ?? 0}</strong></span>
                              <span className="text-red-600 dark:text-red-400">Failed: <strong>{waEdgeStatus?.deliveryOverview?.failed ?? 0}</strong></span>
                            </div>
                          </div>
                          <div className="rounded-lg border border-border bg-card p-3 space-y-1">
                            <p className="text-[11px] font-semibold text-foreground">API Telemetry</p>
                            <p className="text-[11px] text-muted-foreground truncate">
                              Last Success: {waEdgeStatus?.lastSuccessfulRequest?.created_at
                                ? `${new Date(waEdgeStatus.lastSuccessfulRequest.created_at).toLocaleString('en-IN')} (${waEdgeStatus.lastSuccessfulRequest.action})`
                                : 'None recorded'}
                            </p>
                            <p className="text-[11px] text-red-600 dark:text-red-400 truncate">
                              Last Error: {waEdgeStatus?.lastApiError?.meta_error_message
                                ? `[${waEdgeStatus.lastApiError.meta_error_code || 'ERR'}] ${waEdgeStatus.lastApiError.meta_error_message}`
                                : 'None'}
                            </p>
                          </div>
                        </div>

                        {/* Inline Send Test WhatsApp Message */}
                        <div className="rounded-lg border border-border bg-card p-3.5 space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <p className="text-xs font-semibold text-foreground">Send Test WhatsApp Message</p>
                              <p className="text-[11px] text-muted-foreground">Dispatches a live Meta Cloud API message via whatsapp-send-message Edge Function.</p>
                            </div>
                            <Select
                              value={waTestForm.mode}
                              onValueChange={(v) => setWaTestForm(f => ({ ...f, mode: v as 'template' | 'text' }))}
                            >
                              <SelectTrigger className="w-40 h-8 text-xs"><SelectValue /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value="template">Approved Template</SelectItem>
                                <SelectItem value="text">Text (24h Window)</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div className="space-y-1">
                              <Label className="text-xs">Recipient Phone *</Label>
                              <Input
                                placeholder="919876543210"
                                value={waTestForm.to}
                                onChange={(e) => setWaTestForm(f => ({ ...f, to: e.target.value }))}
                              />
                            </div>
                            {waTestForm.mode === 'template' ? (
                              <div className="grid grid-cols-2 gap-2">
                                <div className="space-y-1">
                                  <Label className="text-xs">Template Name</Label>
                                  <Input
                                    placeholder="hello_world"
                                    value={waTestForm.templateName}
                                    onChange={(e) => setWaTestForm(f => ({ ...f, templateName: e.target.value }))}
                                  />
                                </div>
                                <div className="space-y-1">
                                  <Label className="text-xs">Language</Label>
                                  <Input
                                    placeholder="en_US"
                                    value={waTestForm.templateLanguage}
                                    onChange={(e) => setWaTestForm(f => ({ ...f, templateLanguage: e.target.value }))}
                                  />
                                </div>
                              </div>
                            ) : (
                              <div className="space-y-1">
                                <Label className="text-xs">Test Message Text</Label>
                                <Input
                                  placeholder="Test message..."
                                  value={waTestForm.text}
                                  onChange={(e) => setWaTestForm(f => ({ ...f, text: e.target.value }))}
                                />
                              </div>
                            )}
                          </div>
                          {waTestResult && (
                            <div className={cn(
                              'rounded-md border px-3 py-2 text-xs',
                              waTestResult.ok
                                ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-300'
                                : 'bg-red-500/10 border-red-500/25 text-red-700 dark:text-red-300'
                            )}>
                              <p className="font-medium">{waTestResult.message}</p>
                              {waTestResult.messageId && (
                                <p className="text-[11px] opacity-90 mt-0.5">Meta Message ID: {waTestResult.messageId}</p>
                              )}
                            </div>
                          )}
                          <div className="flex justify-end">
                            <Button
                              type="button"
                              variant="gold"
                              size="sm"
                              disabled={sendingWaTest}
                              className="h-8 text-xs gap-1.5"
                              onClick={async () => {
                                const parsed = normalizeWhatsAppNumberClient(waTestForm.to)
                                if (!parsed.ok) {
                                  setWaTestResult({ ok: false, message: parsed.error })
                                  toast({ title: 'Invalid Recipient', description: parsed.error, variant: 'destructive' })
                                  return
                                }
                                setSendingWaTest(true)
                                setWaTestResult(null)
                                try {
                                  const res = await sendWhatsAppViaEdge({
                                    to: parsed.digits,
                                    messageType: waTestForm.mode,
                                    text: waTestForm.mode === 'text' ? waTestForm.text : undefined,
                                    template: waTestForm.mode === 'template'
                                      ? { name: waTestForm.templateName.trim() || 'hello_world', language: waTestForm.templateLanguage.trim() || 'en_US' }
                                      : undefined,
                                    idempotencyKey: `settings-test-${Date.now()}`,
                                  })
                                  if (!res.ok) {
                                    throw new Error(res.error || 'Failed to send test WhatsApp message')
                                  }
                                  setWaTestResult({
                                    ok: true,
                                    message: res.message || 'Accepted by Meta WhatsApp Cloud API.',
                                    messageId: res.messageId,
                                  })
                                  toast({ title: '✅ Test WhatsApp Accepted by Meta', description: `Message ID: ${res.messageId}` })
                                  await refreshWhatsAppEdgeStatus(!waEdgeStatus?.phoneProfile)
                                } catch (err: any) {
                                  const errMsg = err?.message || 'Test message failed'
                                  setWaTestResult({ ok: false, message: errMsg })
                                  toast({ title: 'Test Message Failed', description: errMsg, variant: 'destructive' })
                                  await refreshWhatsAppEdgeStatus(!waEdgeStatus?.phoneProfile)
                                } finally {
                                  setSendingWaTest(false)
                                }
                              }}
                            >
                              {sendingWaTest ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                              Send Test Message
                            </Button>
                          </div>
                        </div>
                      </div>

                      <div className="pt-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setShowLegacyWaFields(v => !v)}
                          className="h-7 px-2 text-[11px] text-muted-foreground hover:text-foreground"
                        >
                          {showLegacyWaFields ? 'Hide Legacy Database Override Fields' : 'Show Legacy Database Override Fields (Optional)'}
                        </Button>
                      </div>

                      {showLegacyWaFields && (
                        <div className="space-y-3 rounded-lg border border-border/60 p-3 bg-muted/10">
                          <p className="text-[11px] text-muted-foreground">
                            Optional legacy fallback only. Production Meta Cloud API operations securely use Supabase Edge Function secrets (`WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`).
                          </p>
                          <FieldRow label="Access Token" hint="Optional fallback token">
                            <SecretField
                              id="wa"
                              value={comm.waToken || ''}
                              onChange={(v) => setComm({ ...comm, waToken: v })}
                              placeholder="EAAx..."
                              showKey={showKey}
                              setShowKey={setShowKey}
                              revealedValue={revealedSecrets.wa}
                              revealing={revealingKey.wa}
                              onReveal={handleRevealSecret}
                            />
                          </FieldRow>
                          <FieldRow label="Phone Number ID">
                            <Input
                              placeholder="104856..."
                              value={comm.waPhoneId || ''}
                              onChange={(e) => setComm({ ...comm, waPhoneId: e.target.value })}
                            />
                          </FieldRow>
                        </div>
                      )}
                    </div>
                  )}

                  {comm.waProvider === 'twilio' && (
                    <>
                      <FieldRow label="Twilio Account SID">
                        <Input
                          placeholder="AC..."
                          value={(comm as any).twilioWaSid || ''}
                          onChange={(e) => setComm({ ...comm, twilioWaSid: e.target.value } as any)}
                        />
                      </FieldRow>
                      <FieldRow label="Twilio WhatsApp Token">
                        <SecretField
                          id="twilioWaToken"
                          value={(comm as any).twilioWaToken || ''}
                          onChange={(v) => setComm({ ...comm, twilioWaToken: v } as any)}
                          placeholder="Auth Token"
                          showKey={showKey}
                          setShowKey={setShowKey}
                          revealedValue={revealedSecrets.twilioWaToken}
                          revealing={revealingKey.twilioWaToken}
                          onReveal={handleRevealSecret}
                        />
                      </FieldRow>
                      <FieldRow label="Twilio WhatsApp From Number" hint="Optional E.164 sender (defaults to Twilio Sandbox +14155238886)">
                        <Input
                          placeholder="+14155238886"
                          value={(comm as any).twilioWaPhoneNumber || ''}
                          onChange={(e) => setComm({ ...comm, twilioWaPhoneNumber: e.target.value } as any)}
                        />
                      </FieldRow>
                    </>
                  )}

                  <div className="flex justify-end pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleTestConnection('whatsapp')}
                      disabled={testingChannel === 'whatsapp'}
                      className="text-xs h-8"
                    >
                      {testingChannel === 'whatsapp' && <Loader2 className="h-3 w-3 animate-spin mr-1.5" />}
                      Test WhatsApp Connection
                    </Button>
                  </div>
                </div>
              </div>

              <Separator />

              {/* SMS Configuration */}
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-border/60 pb-2">
                  <p className="text-xs font-semibold text-gold"><Smartphone className="inline-block size-4 shrink-0 align-text-bottom" /> SMS Provider</p>
                  <Select
                    value={comm.smsProvider || 'MSG91'}
                    onValueChange={(val) => setComm({ ...comm, smsProvider: val })}
                  >
                    <SelectTrigger className="w-40 h-8">
                      <SelectValue placeholder="Select SMS" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="MSG91">MSG91</SelectItem>
                      <SelectItem value="Twilio">Twilio</SelectItem>
                      <SelectItem value="TextLocal">TextLocal</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-3">
                  {comm.smsProvider === 'MSG91' && (
                    <>
                      <FieldRow label="MSG91 Authkey">
                        <SecretField
                          id="msg91"
                          value={(comm as any).msg91Authkey || ''}
                          onChange={(v) => setComm({ ...comm, msg91Authkey: v } as any)}
                          placeholder="Authkey"
                          showKey={showKey}
                          setShowKey={setShowKey}
                          revealedValue={revealedSecrets.msg91}
                          revealing={revealingKey.msg91}
                          onReveal={handleRevealSecret}
                        />
                      </FieldRow>
                      <FieldRow label="MSG91 Template ID">
                        <Input
                          placeholder="Template ID"
                          value={(comm as any).msg91TemplateId || ''}
                          onChange={(e) => setComm({ ...comm, msg91TemplateId: e.target.value } as any)}
                        />
                      </FieldRow>
                    </>
                  )}

                  {comm.smsProvider === 'Twilio' && (
                    <>
                      <FieldRow label="Twilio SMS sender"><Input value={comm.twilioSmsNumber} onChange={e=>setComm({...comm,twilioSmsNumber:e.target.value})} placeholder="+1…" /></FieldRow>
                    <FieldRow label="Account SID">
                        <Input
                          placeholder="AC..."
                          value={(comm as any).twilioAccountSid || ''}
                          onChange={(e) => setComm({ ...comm, twilioAccountSid: e.target.value } as any)}
                        />
                      </FieldRow>
                      <FieldRow label="Auth Token">
                        <SecretField
                          id="twilio"
                          value={(comm as any).twilioAuthToken || ''}
                          onChange={(v) => setComm({ ...comm, twilioAuthToken: v } as any)}
                          placeholder="Auth Token"
                          showKey={showKey}
                          setShowKey={setShowKey}
                          revealedValue={revealedSecrets.twilio}
                          revealing={revealingKey.twilio}
                          onReveal={handleRevealSecret}
                        />
                      </FieldRow>
                    </>
                  )}

                  {comm.smsProvider === 'TextLocal' && (
                    <FieldRow label="TextLocal API Key">
                      <SecretField
                        id="textlocal"
                        value={(comm as any).textlocalApiKey || ''}
                        onChange={(v) => setComm({ ...comm, textlocalApiKey: v } as any)}
                        placeholder="API Key"
                        showKey={showKey}
                        setShowKey={setShowKey}
                        revealedValue={revealedSecrets.textlocal}
                        revealing={revealingKey.textlocal}
                        onReveal={handleRevealSecret}
                      />
                    </FieldRow>
                  )}

                  <div className="flex justify-end pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleTestConnection('sms')}
                      disabled={testingChannel === 'sms'}
                      className="text-xs h-8"
                    >
                      {testingChannel === 'sms' && <Loader2 className="h-3 w-3 animate-spin mr-1.5" />}
                      Test SMS Connection
                    </Button>
                  </div>
                </div>
              </div>

              <Separator />

              {/* Google Workspace Calendar OAuth Card */}
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-border/60 pb-2">
                  <p className="text-xs font-semibold text-gold"><Calendar className="inline-block size-4 shrink-0 align-text-bottom" /> Google Workspace Calendar Connection</p>
                  {isGoogleConnected ? (
                    <span className="flex items-center gap-1 text-[11px] font-medium text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                      <CheckCircle2 className="h-3 w-3" /> Connected
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 text-[11px] font-medium text-yellow-400 bg-yellow-500/10 px-2 py-0.5 rounded-full border border-yellow-500/20">
                      Disconnected
                    </span>
                  )}
                </div>

                <div className="bg-muted/10 border border-border/50 rounded-lg p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-foreground">Sync Meetings & Schedule Events</p>
                    <p className="text-[11px] text-muted-foreground max-w-md">
                      Connect your organization's Google Calendar. This enables bi-directional synchronization of Cal.com appointments, Google Meet generation, and meeting details mapping directly into the dashboard.
                    </p>
                    {isGoogleConnected && googleEmail && (
                      <p className="text-[11px] text-emerald-400 font-medium pt-1">
                        Connected Account: <span className="font-semibold text-emerald-400">{googleEmail}</span>
                      </p>
                    )}
                  </div>
                  <div>
                    {isGoogleConnected ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={disconnecting}
                        onClick={handleDisconnectGoogle}
                        className="text-xs text-red-400 hover:text-red-400 h-9 shrink-0 gap-1.5"
                      >
                        {disconnecting ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Unlink className="h-3.5 w-3.5" />
                        )}
                        Disconnect Google
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="gold"
                        size="sm"
                        onClick={async () => {
                          const { data: { session } } = await supabase.auth.getSession()
                          if (hasUnsavedChanges) return toast({ title: 'Save or discard your changes before connecting Google.' })
                          try {
        const res=await fetch('/api/google/auth',{headers:{Authorization:'Bearer '+session?.access_token},cache:'no-store'})
        const data=await res.json()
        if(!res.ok || !data.url) throw Error(data.error||'Could not start Calendar connection.')
        window.location.assign(data.url)
      } catch(error) {
        toast({title:'Calendar connection failed',description:error instanceof Error?error.message:'Try again.',variant:'destructive'})

      }
                        }}
                        className="text-xs h-9 shrink-0 gap-1.5 font-medium"
                      >
                        <Link className="h-3.5 w-3.5" />
                        Connect Google Calendar
                      </Button>
                    )}
                  </div>
                </div>
              </div>

            </CardContent>
          </Card>
        </TabsContent>

        {/* ── AI ENGINE ──────────────────────────────── */}
        <TabsContent value="ai">
          <Card>
            <CardHeader><CardTitle className="text-sm flex items-center gap-2"><Cpu className="h-4 w-4 text-gold" />AI Engine Configuration</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <p className="text-xs text-muted-foreground bg-muted/40 rounded-lg p-3">AI powers PRD generation, project planning, and marketing analysis. Keys are stored locally and never shared.</p>
              <FieldRow label="Default Provider">
                <Select value={ai.defaultProvider} onValueChange={v => setAi({ ...ai, defaultProvider: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="claude">Claude (Anthropic)</SelectItem>
                    <SelectItem value="openai">OpenAI</SelectItem>
                    <SelectItem value="gemini">Gemini (Google)</SelectItem>
                  </SelectContent>
                </Select>
              </FieldRow>
              <Separator />
              <FieldRow label="Claude API Key" hint="Anthropic">
                <SecretField id="claude" value={ai.claudeKey} onChange={v => setAi({ ...ai, claudeKey: v })} placeholder="sk-ant-..." showKey={showKey} setShowKey={setShowKey} revealedValue={revealedSecrets.claude} revealing={revealingKey.claude} onReveal={handleRevealSecret} />
              </FieldRow>
              <FieldRow label="OpenAI API Key" hint="ChatGPT / GPT-4">
                <SecretField id="openai" value={ai.openaiKey} onChange={v => setAi({ ...ai, openaiKey: v })} placeholder="sk-..." showKey={showKey} setShowKey={setShowKey} revealedValue={revealedSecrets.openai} revealing={revealingKey.openai} onReveal={handleRevealSecret} />
              </FieldRow>
              <FieldRow label="Gemini API Key" hint="Google AI">
                <SecretField id="gemini" value={ai.geminiKey} onChange={v => setAi({ ...ai, geminiKey: v })} placeholder="AIza..." showKey={showKey} setShowKey={setShowKey} revealedValue={revealedSecrets.gemini} revealing={revealingKey.gemini} onReveal={handleRevealSecret} />
              </FieldRow>
              <Separator />
              <FieldRow label="Providers Catalog" hint="Open the dedicated AI Providers status & model directory">
                <Button asChild variant="outline" size="sm" className="text-xs">
                  <NextLink href="/ai-hub/providers">Open AI Providers</NextLink>
                </Button>
              </FieldRow>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── BRANDING ──────────────────────────────── */}
        <TabsContent value="branding">
          <Card>
            <CardHeader><CardTitle className="text-sm flex items-center gap-2"><Sparkles className="h-4 w-4 text-gold" />Brand Aesthetics & Identity</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <p className="text-xs text-muted-foreground bg-muted/40 rounded-lg p-3">Customize the UI theme colors and portal aesthetics to align with your organization branding.</p>
              <FieldRow label="Primary Accent Color" hint="Used for active states, borders, and buttons">
                <div className="flex items-center gap-3">
                  <Input type="color" className="w-12 h-9 p-0.5 border cursor-pointer rounded" value={company.primaryColor ?? '#D4AF37'} onChange={e => setCompany({ ...company, primaryColor: e.target.value })} />
                  <Input className="w-36" value={company.primaryColor ?? '#D4AF37'} onChange={e => setCompany({ ...company, primaryColor: e.target.value })} placeholder="#D4AF37" />
                </div>
              </FieldRow>
              <FieldRow label="Secondary Slate Color" hint="Used for layouts, panels, and dark surfaces">
                <div className="flex items-center gap-3">
                  <Input type="color" className="w-12 h-9 p-0.5 border cursor-pointer rounded" value={company.secondaryColor ?? '#1A1A1A'} onChange={e => setCompany({ ...company, secondaryColor: e.target.value })} />
                  <Input className="w-36" value={company.secondaryColor ?? '#1A1A1A'} onChange={e => setCompany({ ...company, secondaryColor: e.target.value })} placeholder="#1A1A1A" />
                </div>
              </FieldRow>
              <FieldRow label="Accent Color" hint="Used for PDF headers, borders, and highlights">
                <div className="flex items-center gap-3">
                  <Input type="color" className="w-12 h-9 p-0.5 border cursor-pointer rounded" value={company.accentColor ?? '#3B82F6'} onChange={e => setCompany({ ...company, accentColor: e.target.value })} />
                  <Input className="w-36" value={company.accentColor ?? '#3B82F6'} onChange={e => setCompany({ ...company, accentColor: e.target.value })} placeholder="#3B82F6" />
                </div>
              </FieldRow>
              <Separator />
              <div className="space-y-3">
                <Label className="text-xs font-semibold text-gold">Live Action Preview</Label>
                <div className="p-4 rounded-lg bg-card/60 border border-border flex flex-wrap gap-3 items-center">
                  <Button style={{ backgroundColor: company.primaryColor || '#D4AF37', color: '#000' }} className="h-9 text-xs font-bold">Primary Button</Button>
                  <Button variant="outline" className="h-9 text-xs border-gold/45 text-gold">Outline Button</Button>
                  <span className="text-xs text-muted-foreground">Sample Typography and Link styling</span>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── SECURITY & BACKUPS ─────────────────────── */}
        <TabsContent value="security">
          <Card>
            <CardHeader><CardTitle className="text-sm flex items-center gap-2"><Shield className="h-4 w-4 text-gold" />Security & Storage Management</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <p className="text-xs text-muted-foreground bg-muted/40 rounded-lg p-3">Hardening settings, access guards, rate-limiting variables, and manual storage backups.</p>
              
              <FieldRow label="Password Complexity" hint="Applies to staff creation and administrator password resets">
                <Select value={company.passwordPolicy || 'strong'} onValueChange={v => setCompany({ ...company, passwordPolicy: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="standard">Standard (12 for new staff, 8 for resets)</SelectItem>
                    <SelectItem value="strong">Strong (standard plus uppercase and number)</SelectItem>
                    <SelectItem value="enterprise">Enterprise (12+, uppercase, number and symbol)</SelectItem>
                  </SelectContent>
                </Select>
              </FieldRow>

              <FieldRow label="API Rate Limiting" hint="Per signed-in session and server instance. Changes take up to 30 seconds.">
                <div className="flex items-center gap-2">
                  <Input type="number" className="w-28" value={company.rateLimitRps ?? '10'} onChange={e => setCompany({ ...company, rateLimitRps: e.target.value })} placeholder="10" />
                  <span className="text-xs text-muted-foreground">Requests/sec</span>
                </div>
              </FieldRow>

              <FieldRow label="Backup Schedule Frequency" hint="Private settings snapshots without API secrets. Scheduled daily or on Mondays. Requires the deployment cron secret.">
                <Select value={company.backupFrequency || 'daily'} onValueChange={v => setCompany({ ...company, backupFrequency: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="manual">Manual Backup Only</SelectItem>
                    <SelectItem value="daily">Daily Automatic Backup</SelectItem>
                    <SelectItem value="weekly">Weekly Automatic Backup</SelectItem>
                  </SelectContent>
                </Select>
              </FieldRow>

              <Separator />
              
              <div className="space-y-4">
                <div>
                  <Label className="text-xs font-semibold text-gold">Supabase System Access (Credentials)</Label>
                  <p className="text-[10px] text-muted-foreground mt-0.5">Stored integration credentials. Server connections and backups use the deployment environment.</p>
                </div>
                <FieldRow label="Supabase Project URL">
                  <Input value={comm.supabaseUrl || ''} onChange={e => setComm({ ...comm, supabaseUrl: e.target.value })} placeholder="https://your-project.supabase.co" />
                </FieldRow>
                <FieldRow label="Supabase Anon Key">
                  <SecretField id="supabaseAnon" value={comm.supabaseAnonKey || ''} onChange={v => setComm({ ...comm, supabaseAnonKey: v })} placeholder="eyJhbG..." showKey={showKey} setShowKey={setShowKey} revealedValue={revealedSecrets.supabaseAnon} revealing={revealingKey.supabaseAnon} onReveal={handleRevealSecret} />
                </FieldRow>
                <FieldRow label="Supabase Service Role Key">
                  <SecretField id="supabaseService" value={comm.supabaseServiceKey || ''} onChange={v => setComm({ ...comm, supabaseServiceKey: v })} placeholder="eyJhbG..." showKey={showKey} setShowKey={setShowKey} revealedValue={revealedSecrets.supabaseService} revealing={revealingKey.supabaseService} onReveal={handleRevealSecret} />
                </FieldRow>
              </div>

              <Separator />

              <div className="p-4 rounded-lg bg-red-500/5 border border-red-500/20 space-y-3">
                <div className="space-y-0.5">
                  <p className="text-sm font-semibold">Export workspace settings</p>
                  <p className="text-xs text-muted-foreground">Includes all eight configuration sections and bank details. Passwords, access tokens and API keys are excluded. Keep the downloaded file private.</p>
                </div>
                <Button type="button" variant="outline" size="sm" className="text-xs border-red-500/30 text-red-400 hover:bg-red-500/10" onClick={() => {
                  const backupObj=safeSettings({company,founder,bank,comm,ai,docs,payment,storage})
                  downloadSettingsFile('netgain-settings-'+new Date().toISOString().slice(0,10)+'.json',JSON.stringify(backupObj,null,2),'application/json')
                }}>
                  Download settings JSON
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── NOTIFICATIONS CONFIG ─────────────────── */}
        <TabsContent value="notifications">
          <Card>
            <CardHeader><CardTitle className="text-sm flex items-center gap-2"><Bell className="h-4 w-4 text-gold" />Notification Channels & Rules</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <p className="text-xs text-muted-foreground bg-muted/40 rounded-lg p-3">Choose alerts for the team notification bell and popups. Audit records are always retained.</p>
              
              <div className="space-y-3">
                <div className="flex items-center justify-between border-b border-border/40 pb-2">
                  <div className="space-y-0.5">
                    <Label className="text-xs font-semibold">User Activity Toggles</Label>
                    <p className="text-[10px] text-muted-foreground">Show sign-in and sign-out alerts.</p>
                  </div>
                  <Switch checked={!!company.notifyOnLogin} onCheckedChange={checked => setCompany({ ...company, notifyOnLogin: checked })} />
                </div>

                <div className="flex items-center justify-between border-b border-border/40 pb-2">
                  <div className="space-y-0.5">
                    <Label className="text-xs font-semibold">Billing & Invoices Toggles</Label>
                    <p className="text-[10px] text-muted-foreground">Show alerts when invoices are paid, overdue, or drafted.</p>
                  </div>
                  <Switch checked={!!company.notifyOnInvoice} onCheckedChange={checked => setCompany({ ...company, notifyOnInvoice: checked })} />
                </div>

                <div className="flex items-center justify-between border-b border-border/40 pb-2">
                  <div className="space-y-0.5">
                    <Label className="text-xs font-semibold">Project Deliverables Toggles</Label>
                    <p className="text-[10px] text-muted-foreground">Show alerts on delays, milestones, and requirement uploads.</p>
                  </div>
                  <Switch checked={!!company.notifyOnProject} onCheckedChange={checked => setCompany({ ...company, notifyOnProject: checked })} />
                </div>

                <div className="flex items-center justify-between pb-2">
                  <div className="space-y-0.5">
                    <Label className="text-xs font-semibold">Support Tickets Toggles</Label>
                    <p className="text-[10px] text-muted-foreground">Show alerts on customer support issues creations or closures.</p>
                  </div>
                  <Switch checked={!!company.notifyOnSupport} onCheckedChange={checked => setCompany({ ...company, notifyOnSupport: checked })} />
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── AUDIT LOGS ──────────────────────────────── */}
        <TabsContent value="audit">
          <Card>
            <CardHeader>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <CardTitle className="text-sm flex items-center gap-2"><History className="h-4 w-4 text-gold" />Enterprise Security Audit Trail</CardTitle>
                  <p className="text-xs text-muted-foreground mt-0.5">Search the latest 500 events. CSV export includes the matching rows.</p>
                </div>
                <Button type="button" variant="outline" size="sm" className="text-xs gap-1.5 h-8 font-medium" disabled={auditLoadState !== 'ready'} onClick={() => {
                  downloadSettingsFile('audit-'+new Date().toISOString().slice(0,10)+'.csv',auditCsv(visibleLogs),'text/csv')
                }}>
                  {auditLoadState === 'ready' ? `Export ${visibleLogs.length} rows` : 'Export CSV'}
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                  <Input className="pl-9 text-xs h-8" placeholder="Search actors or actions..." value={auditSearch} onChange={e => setAuditSearch(e.target.value)} />
                </div>
                <Select value={auditFilter} onValueChange={setAuditFilter}>
                  <SelectTrigger className="w-full sm:w-44 text-xs h-8"><SelectValue /></SelectTrigger>
                  <SelectContent className="text-xs">
                    <SelectItem value="all">All Modules</SelectItem>
                    <SelectItem value="system">System Alerts</SelectItem>
                    <SelectItem value="auth">Auth & Session</SelectItem>
                    <SelectItem value="crm">CRM Contacts</SelectItem>
                    <SelectItem value="projects">Projects</SelectItem>
                    <SelectItem value="documents">Documents</SelectItem>
                    <SelectItem value="finance">Finance</SelectItem>
                    <SelectItem value="support">Support Tickets</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {auditLoadState !== 'ready' ? (
                <PageLoadState label="workspace audit history" failed={auditLoadState === 'error'} onRetry={() => void loadAuditLogs()} />
              ) : visibleLogs.length === 0 ? (
                <p className="text-sm text-muted-foreground">No matching workspace audit events.</p>
              ) : (
              <div className="rounded-lg border border-border/60 overflow-hidden bg-card/25">
                <div className="max-h-[400px] overflow-auto">
                  <Table className="text-[11px] text-left min-w-[700px]">
                    <TableHeader>
                      <TableRow className="bg-muted/20 border-b border-border/80 text-muted-foreground font-semibold hover:bg-muted/20">
                        <TableHead className="py-2.5 px-3 h-auto text-[11px]">Actor</TableHead>
                        <TableHead className="py-2.5 px-3 h-auto text-[11px]">Action Description</TableHead>
                        <TableHead className="py-2.5 px-2 h-auto text-[11px]">Module</TableHead>
                        <TableHead className="py-2.5 px-3 h-auto text-[11px] text-right">Timestamp</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody className="divide-y divide-border/20">
                      {visibleLogs
                        .map((log, idx) => (
                          <TableRow key={idx} className="hover:bg-muted/5 transition-colors">
                            <TableCell className="py-2.5 px-3 font-semibold text-foreground truncate max-w-[120px]" title={log.user_name}>{log.user_name}</TableCell>
                            <TableCell className="py-2.5 px-3 text-muted-foreground">{log.action}</TableCell>
                            <TableCell className="py-2.5 px-2 uppercase font-mono text-[9px] text-primary">{log.module}</TableCell>
                            <TableCell className="py-2.5 px-3 text-right text-muted-foreground">{new Date(log.created_at).toLocaleString('en-IN', { hour12: true, dateStyle: 'short', timeStyle: 'short' })}</TableCell>
                          </TableRow>
                        ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── PAYMENT GATEWAY ────────────────────────────────── */}
        <TabsContent value="payment">
          <Card>
            <CardHeader><CardTitle className="text-sm flex items-center gap-2"><CreditCard className="h-4 w-4 text-gold" />Razorpay Integration</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <FieldRow label="Enable Razorpay" hint="Allow clients to pay invoices directly via Razorpay">
                <Select value={payment.razorpayEnabled ? 'true' : 'false'} onValueChange={(v) => setPayment({ ...payment, razorpayEnabled: v === 'true' })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="true">Enabled</SelectItem>
                    <SelectItem value="false">Disabled</SelectItem>
                  </SelectContent>
                </Select>
              </FieldRow>
              <Separator />
              <FieldRow label="Environment" hint="Use Test for development, Live for production">
                <Select value={payment.razorpayMode} onValueChange={(v) => setPayment({ ...payment, razorpayMode: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="test">Test Mode</SelectItem>
                    <SelectItem value="live">Live Mode</SelectItem>
                  </SelectContent>
                </Select>
              </FieldRow>
              <FieldRow label="Razorpay Key ID">
                <Input value={payment.razorpayKeyId} onChange={e => setPayment({ ...payment, razorpayKeyId: e.target.value })} placeholder="rzp_test_..." />
              </FieldRow>
              <FieldRow label="Razorpay Secret Key">
                <SecretField id="rzp_secret" value={payment.razorpaySecretKey} onChange={v => setPayment({ ...payment, razorpaySecretKey: v })} placeholder="secret_..." showKey={showKey} setShowKey={setShowKey} revealedValue={revealedSecrets.rzp_secret} revealing={revealingKey.rzp_secret} onReveal={handleRevealSecret} />
              </FieldRow>
              <FieldRow label="Webhook Secret" hint="Used to verify webhook events from Razorpay">
                <SecretField id="rzp_webhook" value={payment.razorpayWebhookSecret} onChange={v => setPayment({ ...payment, razorpayWebhookSecret: v })} placeholder="webhook_secret..." showKey={showKey} setShowKey={setShowKey} revealedValue={revealedSecrets.rzp_webhook} revealing={revealingKey.rzp_webhook} onReveal={handleRevealSecret} />
              </FieldRow>
              <FieldRow label="Currency">
                <Input value={payment.currency} onChange={e => setPayment({ ...payment, currency: e.target.value })} placeholder="INR" />
              </FieldRow>
              <div className="flex justify-end pt-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleTestConnection('payment')}
                  disabled={testingChannel === 'payment'}
                  className="text-xs h-8"
                >
                  {testingChannel === 'payment' && <Loader2 className="h-3 w-3 animate-spin mr-1.5" />}
                  Test Razorpay Connection
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── STORAGE PROVIDERS ──────────────────────────────── */}
        <TabsContent value="storage">
          <Card>
            <CardHeader><CardTitle className="text-sm flex items-center gap-2"><Cloud className="h-4 w-4 text-gold" />Storage Providers & Google Drive</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-xl border border-border/80 bg-muted/20 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-lg bg-gold/10 text-gold shrink-0 mt-0.5">
                    <HardDrive className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-semibold">Google Drive Account</p>
                      {loadingDriveConn ? (
                        <Badge variant="outline" className="text-[10px]">Checking…</Badge>
                      ) : driveConnectionState === 'connected' ? (
                        <Badge variant="outline" className="text-[10px] border-emerald-500/30 bg-emerald-500/10 text-emerald-500">Connected</Badge>
                      ) : driveConnectionState === 'reconnect' ? (
                        <Badge variant="outline" className="text-[10px] border-amber-500/30 text-amber-600 dark:text-amber-400">Reconnect needed</Badge>
                      ) : (
                        <Badge variant="outline" className="text-[10px] text-muted-foreground">Not connected</Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {driveConnectionState === 'connected'
                        ? `Linked to ${driveConn?.email || 'Google Drive'} — new and existing projects automatically provision their Drive workspace folder.`
                        : driveConnectionState === 'reconnect'
                          ? 'Your existing Drive link needs attention. Reconnect to restore access without unlinking first.'
                          : 'Connect Google Drive once here to enable automatic project Drive workspaces and direct Drive uploads.'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {driveConn?.connected && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={actioningDriveConn}
                      onClick={() => { void handleDisconnectGoogleDrive() }}
                      className="text-xs h-8 text-red-400 border-red-500/20 hover:bg-red-500/10 gap-1.5"
                    >
                      {actioningDriveConn ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Unlink className="h-3.5 w-3.5" />}
                      Disconnect
                    </Button>
                  )}
                  {driveConnectionState !== 'connected' && (
                    <Button
                      type="button"
                      variant="gold"
                      size="sm"
                      disabled={loadingDriveConn || actioningDriveConn}
                      onClick={() => { void handleConnectGoogleDrive() }}
                      className="text-xs h-8 gap-1.5 font-medium"
                    >
                      {actioningDriveConn ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Link className="h-3.5 w-3.5" />}
                      {driveConnectionState === 'reconnect' ? 'Reconnect Google Drive' : 'Connect Google Drive'}
                    </Button>
                  )}
                </div>
              </div>
              <FieldRow label="Enable Google Drive Integration" hint="Allow access to connected Drive workspaces. Disabling keeps existing links intact.">
                <Select value={storage.enableGoogleDrive ? 'true' : 'false'} onValueChange={(v) => setStorage({ ...storage, enableGoogleDrive: v === 'true', defaultLocation:v==='true'?storage.defaultLocation:'internal' })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="true">Enabled</SelectItem>
                    <SelectItem value="false">Disabled</SelectItem>
                  </SelectContent>
                </Select>
              </FieldRow>
              <Separator />
              <FieldRow label="Default Upload Location" hint="Default destination when uploading files">
                <Select value={storage.defaultLocation} onValueChange={(v) => setStorage({ ...storage, defaultLocation: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="internal">Netgain Storage (Internal)</SelectItem>
                    <SelectItem value="google-drive">Google Drive</SelectItem>
                  </SelectContent>
                </Select>
              </FieldRow>
              <Separator />
              <FieldRow label="Client Upload Permissions" hint="Allow clients to upload files directly to Google Drive workspaces">
                <Select value={storage.enableClientUpload ? 'true' : 'false'} onValueChange={(v) => setStorage({ ...storage, enableClientUpload: v === 'true' })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="true">Allowed</SelectItem>
                    <SelectItem value="false">Restricted to Team Members Only</SelectItem>
                  </SelectContent>
                </Select>
              </FieldRow>
              <FieldRow label="Allow Folder Upload" hint="Enable uploading nested folder structures to Google Drive">
                <Select value={storage.allowFolderUpload ? 'true' : 'false'} onValueChange={(v) => setStorage({ ...storage, allowFolderUpload: v === 'true' })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="true">Allowed</SelectItem>
                    <SelectItem value="false">Disabled</SelectItem>
                  </SelectContent>
                </Select>
              </FieldRow>
              <FieldRow label="Allow Large Files" hint="Support uploading files larger than 100MB directly to Google Drive">
                <Select value={storage.allowLargeFiles ? 'true' : 'false'} onValueChange={(v) => setStorage({ ...storage, allowLargeFiles: v === 'true' })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="true">Allowed</SelectItem>
                    <SelectItem value="false">Restricted (Max 100MB)</SelectItem>
                  </SelectContent>
                </Select>
              </FieldRow>
              <FieldRow label="Auto Create Project Folder" hint="Automatically generate Drive folder structure when linking new projects">
                <Select value={storage.autoCreateFolder ? 'true' : 'false'} onValueChange={(v) => setStorage({ ...storage, autoCreateFolder: v === 'true' })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="true">Enabled (Generate default subfolders)</SelectItem>
                    <SelectItem value="false">Disabled (Link empty folder)</SelectItem>
                  </SelectContent>
                </Select>
              </FieldRow>
              <FieldRow label="Sync Collaborator Permissions" hint="Sync Drive sharing roles into the portal when opening permissions. This never grants access automatically.">
                <Select value={storage.syncPermissions ? 'true' : 'false'} onValueChange={(v) => setStorage({ ...storage, syncPermissions: v === 'true' })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="true">Enabled</SelectItem>
                    <SelectItem value="false">Disabled</SelectItem>
                  </SelectContent>
                </Select>
              </FieldRow>
              <FieldRow label="Enable Preview inside ERP" hint="Attempt to preview PDFs, images, and Office documents inside the portal">
                <Select value={storage.enablePreview ? 'true' : 'false'} onValueChange={(v) => setStorage({ ...storage, enablePreview: v === 'true' })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="true">Enabled</SelectItem>
                    <SelectItem value="false">Open in Google Drive Directly</SelectItem>
                  </SelectContent>
                </Select>
              </FieldRow>
              <FieldRow label="Enable Google Activity Logging" hint="Log file views, renames, copies, and sharing inside ERP audit logs">
                <Select value={storage.enableActivityLog ? 'true' : 'false'} onValueChange={(v) => setStorage({ ...storage, enableActivityLog: v === 'true' })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="true">Enabled</SelectItem>
                    <SelectItem value="false">Disabled</SelectItem>
                  </SelectContent>
                </Select>
              </FieldRow>
            </CardContent>
          </Card>
        </TabsContent>
        </div>
      </Tabs>

      {/* Bottom Save Button */}
      <div className="flex justify-end pb-8">
        <Button
          variant={saved ? 'secondary' : 'gold'}
          size="lg"
          onClick={handleSave}
          disabled={saving}
          className="gap-2"
        >
          {saving ? (
            <><Loader2 className="h-4 w-4 animate-spin" />Saving...</>
          ) : saved ? (
            <><CheckCircle2 className="h-4 w-4" />All Settings Saved!</>
          ) : (
            <><Save className="h-4 w-4" />Save All Settings</>
          )}
        </Button>
      </div>
    </div>
  )
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<PageLoadState label="workspace settings" />}>
      <SettingsPageContent />
    </Suspense>
  )
}
