'use client'
import { useState, useEffect, useRef } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Plus, MessageSquare, Mail, Phone, Send, Clock, User, Search, History, Edit, Trash2, Loader2, CheckCircle2, AlertCircle, CheckCheck, RefreshCw, Image as ImageIcon, FileText, Video, ShieldCheck } from 'lucide-react'
import { Switch } from '@/components/ui/switch'
import Link from 'next/link'
import { formatDateTime, getInitials, cn } from '@/lib/utils'
import { useToast } from '@/hooks/use-toast'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { ClientAutocomplete } from '@/components/ui/client-autocomplete'
import { useCRMClients } from '@/hooks/use-crm-clients'
import { supabase, isSupabaseConfigured } from '@/lib/supabase'
import { PageHeader } from '@/components/ui/page-header'
import {
  fetchWhatsAppIntegrationStatus,
  fetchMetaApprovedTemplates,
  sendWhatsAppViaEdge,
  uploadWhatsAppTemplateHeaderMedia,
  normalizeWhatsAppNumberClient,
  fileToBase64,
  type WhatsAppIntegrationStatus,
  type WhatsAppOutboundType,
  type WhatsAppTemplateSummary,
} from '@/lib/whatsapp-client'


const commHistory = [
  { id: 'c1', client: 'FashionHub India', channel: 'email', subject: 'Invoice #INV-0891 Payment Reminder', preview: 'Dear Priya, This is a friendly reminder...', sentAt: '2024-06-04T10:30:00', sentBy: 'Devon S.', status: 'sent' },
  { id: 'c2', client: 'Urban Edge Co.', channel: 'whatsapp', subject: 'Quotation Follow-up', preview: 'Hi Aaron! Just checking in on the quotation...', sentAt: '2024-06-03T14:15:00', sentBy: 'Anjali R.', status: 'sent' },
  { id: 'c3', client: 'TechCore Solutions', channel: 'email', subject: 'Project Update — Week 8', preview: 'Hi Ramesh, Here is your weekly project update...', sentAt: '2024-06-02T09:00:00', sentBy: 'Devon S.', status: 'sent' },
]

const initialTemplates = [
  { id: 't1', name: 'Payment Reminder', channel: 'email', subject: 'Invoice Payment Reminder — {InvoiceID}', body: 'Dear {ClientName},\n\nThis is a friendly reminder that Invoice {InvoiceID} for ₹{Amount} is due on {DueDate}.\n\nKindly process the payment at your earliest convenience.\n\nThank you for your business!\n\nBest regards,\nNetgain Studio' },
  { id: 't2', name: 'Quotation Follow-up', channel: 'whatsapp', subject: '', body: 'Hi {ClientName}! 👋\n\nJust checking in on the quotation we sent on {Date}.\n\nDo you have any questions or would you like to discuss further?\n\nWe\'re excited to work with {BusinessName}! 🚀' },
  { id: 't3', name: 'Project Kickoff', channel: 'email', subject: 'Kickoff Confirmation — {ProjectName}', body: 'Dear {ClientName},\n\nWe are thrilled to officially kick off "{ProjectName}"!\n\nKickoff Call: {Date} at {Time}\nYour PM: {PMName}\n\nWe will send over a project timeline and initial requirements in the next 24 hours.\n\nBest regards,\nNetgain Studio' },
  { id: 't4', name: 'Monthly Report Ready', channel: 'email', subject: 'Your {Month} Marketing Report is Ready', body: 'Dear {ClientName},\n\nYour {Month} performance report is ready! 📊\n\nHighlights:\n• ROAS: {ROAS}x\n• Leads: {Leads}\n• Revenue: ₹{Revenue}\n\nFind the full report attached. Let us know if you have questions!\n\nBest regards,\nNetgain Studio' },
]

const channelIcon: Record<string, any> = { email: Mail, whatsapp: Phone, sms: MessageSquare }
const channelColor: Record<string, string> = { email: 'text-blue-400 bg-blue-500/10', whatsapp: 'text-green-400 bg-green-500/10', sms: 'text-purple-400 bg-purple-500/10' }

const TEMPLATE_PLACEHOLDERS = [
  '{ClientName}',
  '{BusinessName}',
  '{ProjectName}',
  '{InvoiceID}',
  '{Amount}',
  '{DueDate}',
  '{Date}',
  '{Time}',
  '{DocumentLink}',
  '{DocumentName}',
  '{DocumentType}',
  '{ValidUntil}',
] as const

const SAMPLE_PLACEHOLDER_VALUES: Record<string, string> = {
  ClientName: 'Priya Sharma',
  BusinessName: 'FashionHub India',
  ProjectName: 'Brand Growth Retainer',
  InvoiceID: 'NG-INV-2026-1042',
  Amount: '25,000',
  DueDate: '15 Dec 2026',
  DocumentLink: 'https://erp.netgainstudio.com/portal',
  DocumentName: 'Tax Invoice NG-INV-2026-1042',
  DocumentType: 'Invoice',
  ValidUntil: '31 Dec 2026',
}

function extractPlaceholders(text: string): string[] {
  const matches = new Set<string>()
  const regex = /(^|[^{])\{([A-Za-z][A-Za-z0-9_]*)\}(?!\})/g
  let m: RegExpExecArray | null
  while ((m = regex.exec(text)) !== null) {
    matches.add(m[2])
  }
  return Array.from(matches)
}

function resolveTemplatePlaceholders(
  text: string,
  opts: { client?: { name?: string; business?: string } | null; customVars?: Record<string, string>; useSamples?: boolean } = {}
): string {
  if (!text) return text
  const now = new Date()
  const builtIn: Record<string, string> = {
    Date: now.toLocaleDateString('en-IN'),
    Time: now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
  }
  if (opts.client) {
    if (opts.client.name) builtIn.ClientName = opts.client.name
    if (opts.client.business || opts.client.name) builtIn.BusinessName = opts.client.business || opts.client.name || ''
  }

  return text.replace(/(^|[^{])\{([A-Za-z][A-Za-z0-9_]*)\}(?!\})/g, (full, prefix, key) => {
    const customVal = opts.customVars?.[key]?.trim()
    if (customVal) return `${prefix}${customVal}`
    if (builtIn[key]) return `${prefix}${builtIn[key]}`
    if (opts.useSamples && SAMPLE_PLACEHOLDER_VALUES[key]) return `${prefix}${SAMPLE_PLACEHOLDER_VALUES[key]}`
    return full
  })
}

function getMetaVariableIndexes(text: string): number[] {
  return Array.from(new Set(Array.from(text.matchAll(/\{\{\s*(\d+)\s*\}\}/g), match => Number(match[1]))))
    .sort((a, b) => a - b)
}

function getWaTemplateComponent(template: WhatsAppTemplateSummary | undefined, type: string): any | undefined {
  return template?.components?.find(component => String(component?.type || '').toUpperCase() === type)
}

function getWaDynamicButtons(template: WhatsAppTemplateSummary | undefined): Array<{ index: number; sub_type: 'quick_reply' | 'url' }> {
  const buttons = getWaTemplateComponent(template, 'BUTTONS')?.buttons || []
  return buttons.flatMap((button: any, index: number) => {
    const type = String(button?.type || '').toUpperCase()
    if (type === 'QUICK_REPLY') return [{ index, sub_type: 'quick_reply' as const }]
    if (type === 'URL' && getMetaVariableIndexes(String(button?.url || '')).length > 0) return [{ index, sub_type: 'url' as const }]
    return []
  })
}

function describeWhatsAppError(error: any): string {
  const diagnostics = error?.diagnostics || error?.details?.diagnostics
  if (!diagnostics) return error?.message || 'Unable to send WhatsApp message.'
  const parts = [
    diagnostics.httpStatus ? `HTTP ${diagnostics.httpStatus}` : '',
    diagnostics.metaErrorCode ? `Meta #${diagnostics.metaErrorCode}` : '',
    diagnostics.metaErrorMessage || '',
    diagnostics.metaErrorSubcode ? `Subcode ${diagnostics.metaErrorSubcode}` : '',
    diagnostics.errorDataDetails || '',
    diagnostics.failureStage ? `Stage: ${diagnostics.failureStage}` : '',
    diagnostics.endpoint ? `Endpoint: ${diagnostics.endpoint}` : '',
    diagnostics.fbtraceId ? `Trace: ${diagnostics.fbtraceId}` : '',
  ].filter(Boolean)
  return parts.join(' | ')
}

function formatFileSize(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export default function CommunicationsPage() {
  const { clients: crmClients } = useCRMClients()
  const [templates, setTemplates] = useState<typeof initialTemplates>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('nbos_comm_templates')
        if (saved) {
          const parsed = JSON.parse(saved)
          if (Array.isArray(parsed) && parsed.length > 0) return parsed
        }
      } catch { /* ignore */ }
    }
    return initialTemplates
  })

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        const serializable = templates.map(({ attachments: _a, ...rest }: any) => rest)
        localStorage.setItem('nbos_comm_templates', JSON.stringify(serializable))
      } catch { /* ignore */ }
    }
  }, [templates])

  const [showCompose, setShowCompose] = useState(false)
  const [showCreateTemplate, setShowCreateTemplate] = useState(false)
  const [search, setSearch] = useState('')
  const { toast } = useToast()
  const [form, setForm] = useState({
    client: '',
    recipient: '',
    channel: 'email',
    template: '',
    subject: '',
    body: '',
    attachments: [] as File[],
    waMessageType: 'template' as WhatsAppOutboundType,
    waTemplateName: 'hello_world',
    waTemplateLanguage: 'en_US',
    waTemplateCategory: '',
    waHeaderType: 'none' as 'none' | 'text' | 'image' | 'document' | 'video',
    waHeaderValue: '',
    waBodyParamsText: '',
    waButtonType: 'none' as 'none' | 'quick_reply' | 'url',
    waButtonValue: '',
    waMediaUrl: '',
    waMediaFile: null as File | null,
    waAllowUnrecordedWindow: false,
  })
  const [commConfig, setCommConfig] = useState({
    loaded: false,
    emailConfigured: false,
    emailProvider: 'smtp',
    waConfigured: false,
    waProvider: 'meta',
    smsConfigured: false,
    smsProvider: 'MSG91',
  })
  const [waEdgeStatus, setWaEdgeStatus] = useState<WhatsAppIntegrationStatus | null>(null)
  const [waTemplates, setWaTemplates] = useState<WhatsAppTemplateSummary[]>([])
  const [loadingWaTemplates, setLoadingWaTemplates] = useState(false)
  const [waConversations, setWaConversations] = useState<any[]>([])
  const [waMessages, setWaMessages] = useState<any[]>([])
  const [selectedConvoId, setSelectedConvoId] = useState<string | null>(null)
  const [inboxReplyText, setInboxReplyText] = useState('')
  const [sendingInboxReply, setSendingInboxReply] = useState(false)
  const inFlightSendRef = useRef(false)
  const pendingIdempotencyKeyRef = useRef<string | null>(null)
  
  const [logs, setLogs] = useState<any[]>([])
  const [loadingLogs, setLoadingLogs] = useState(false)
  const [sending, setSending] = useState(false)
  const [sendPhase, setSendPhase] = useState<'idle' | 'uploading' | 'sending'>('idle')
  const [waImagePreview, setWaImagePreview] = useState<string | null>(null)
  const waImageInputRef = useRef<HTMLInputElement>(null)
  const selectedWaTemplate = waTemplates.find(template =>
    template.name === form.waTemplateName && template.language === form.waTemplateLanguage
  )
  const selectedWaHeader = getWaTemplateComponent(selectedWaTemplate, 'HEADER')
  const selectedWaHeaderFormat = String(selectedWaHeader?.format || '').toUpperCase()
  const expectedWaBodyParams = getMetaVariableIndexes(String(getWaTemplateComponent(selectedWaTemplate, 'BODY')?.text || '')).length
  const expectedWaHeaderParams = getMetaVariableIndexes(String(selectedWaHeader?.text || '')).length
  const expectedWaButtons = getWaDynamicButtons(selectedWaTemplate)

  const [nowMs, setNowMs] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 60_000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    let active = true
    if (!form.waMediaFile) {
      queueMicrotask(() => {
        if (active) setWaImagePreview(null)
      })
      return () => { active = false }
    }
    const previewUrl = URL.createObjectURL(form.waMediaFile)
    queueMicrotask(() => {
      if (active) setWaImagePreview(previewUrl)
    })
    return () => {
      active = false
      URL.revokeObjectURL(previewUrl)
    }
  }, [form.waMediaFile])

  const loadWhatsAppInbox = async () => {
    if (!isSupabaseConfigured()) return
    try {
      const { data: convos } = await supabase
        .from('whatsapp_conversations')
        .select('*')
        .order('last_message_at', { ascending: false, nullsFirst: false })
        .limit(100)
      if (convos) {
        setWaConversations(convos)
        setSelectedConvoId(prev => prev || convos[0]?.id || null)
      }
    } catch { /* migration may not have run yet */ }
  }

  const loadConversationMessages = async (convoId: string | null) => {
    if (!convoId || !isSupabaseConfigured()) {
      setWaMessages([])
      return
    }
    try {
      const { data } = await supabase
        .from('whatsapp_messages')
        .select('*')
        .eq('conversation_id', convoId)
        .order('message_timestamp', { ascending: true })
        .limit(200)
      if (data) setWaMessages(data)
    } catch { /* ignore */ }
  }

  const loadEdgeTemplatesAndStatus = async () => {
    try {
      const statusRes = await fetchWhatsAppIntegrationStatus(false)
      setWaEdgeStatus(statusRes)
      if (statusRes.edgeDeployed && statusRes.secrets?.isReadyToSend) {
        setCommConfig(prev => ({ ...prev, loaded: true, waConfigured: true }))
      }
    } catch { /* ignore */ }
  }

  const handleLoadMetaTemplates = async () => {
    setLoadingWaTemplates(true)
    try {
      const res = await fetchMetaApprovedTemplates()
      if (res.ok && Array.isArray(res.templates)) {
        const approved = res.templates.filter(t => String(t.status || '').toUpperCase() === 'APPROVED')
        setWaTemplates(approved.length > 0 ? approved : res.templates)
      }
    } catch { /* ignore */ }
    finally {
      setLoadingWaTemplates(false)
    }
  }

  useEffect(() => {
    let active = true
    async function loadCommConfig(overrideToken?: string) {
      try {
        const { data: { session } } = await supabase.auth.getSession()
        const token = overrideToken || session?.access_token
        const headers: Record<string, string> = {}
        if (token) headers['Authorization'] = `Bearer ${token}`
        const res = await fetch('/api/settings', { headers })
        if (!res.ok || !active) return
        const data = await res.json()
        if (!active) return
        const comm = data?.comm || {}
        const emailProvider = String(comm.emailProvider || 'smtp').toLowerCase()
        const waProvider = String(comm.waProvider || 'meta').toLowerCase()
        const smsProvider = String(comm.smsProvider || 'MSG91').toLowerCase()
        setCommConfig({
          loaded: true,
          emailProvider,
          emailConfigured: emailProvider === 'resend'
            ? Boolean(comm.resendApiKey)
            : emailProvider === 'sendgrid'
              ? Boolean(comm.sendgridApiKey)
              : Boolean(comm.smtpHost && comm.smtpUser),
          waProvider,
          waConfigured: waProvider === 'twilio'
            ? Boolean(comm.twilioWaSid && comm.twilioWaToken)
            : Boolean(comm.waToken && comm.waPhoneId),
          smsProvider,
          smsConfigured: smsProvider === 'twilio'
            ? Boolean(comm.twilioAccountSid && comm.twilioAuthToken)
            : smsProvider === 'textlocal'
              ? Boolean(comm.textlocalApiKey)
              : Boolean(comm.msg91Authkey && comm.msg91TemplateId),
        })
      } catch {
        if (active) setCommConfig(prev => ({ ...prev, loaded: true }))
      }
    }
    queueMicrotask(() => {
      if (!active) return
      void loadCommConfig()
      void loadEdgeTemplatesAndStatus()
      void loadWhatsAppInbox()
    })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_ev, session) => {
      if (session?.access_token) {
        loadCommConfig(session.access_token)
        loadEdgeTemplatesAndStatus()
        loadWhatsAppInbox()
      }
    })
    return () => {
      active = false
      subscription?.unsubscribe()
    }
  }, [])

  useEffect(() => {
    let active = true
    queueMicrotask(() => {
      if (active) void loadConversationMessages(selectedConvoId)
    })
    return () => { active = false }
  }, [selectedConvoId])

  useEffect(() => {
    if (!isSupabaseConfigured()) return
    const waChannel = supabase
      .channel('whatsapp_realtime_inbox')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'whatsapp_conversations' },
        () => { loadWhatsAppInbox() }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'whatsapp_messages' },
        (payload: any) => {
          const rec = payload.new
          if (!rec) return
          if (selectedConvoId && rec.conversation_id === selectedConvoId) {
            setWaMessages(prev => {
              const exists = prev.some(m => m.id === rec.id)
              if (exists) return prev.map(m => (m.id === rec.id ? rec : m))
              return [...prev, rec].sort((a, b) => new Date(a.message_timestamp).getTime() - new Date(b.message_timestamp).getTime())
            })
          }
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(waChannel)
    }
  }, [selectedConvoId])

  useEffect(() => {
    async function fetchLogs() {
      setLoadingLogs(true)
      if (isSupabaseConfigured()) {
        try {
          const { data, error } = await supabase
            .from('communication_logs')
            .select('*')
            .order('timestamp', { ascending: false })
            .limit(100)
          
          if (data) {
            const mapped = data.map((log: any) => {
              const clientInfo = crmClients.find(c => c.email === log.recipient || c.phone === log.recipient)
              return {
                id: log.id,
                client: clientInfo ? (clientInfo.business || clientInfo.name) : log.recipient,
                channel: log.channel,
                subject: log.subject || '',
                preview: log.message,
                sentAt: log.timestamp,
                sentBy: log.provider || 'System',
                status: log.status
              }
            })
            setLogs(mapped)
          }
        } catch (err) {
          console.error(err)
        }
      } else {
        setLogs(commHistory)
      }
      setLoadingLogs(false)
    }
    fetchLogs()

    let channel: any = null
    if (isSupabaseConfigured()) {
      channel = supabase
        .channel('comm_logs_realtime_page')
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'communication_logs' },
          (payload: any) => {
            const newRecord = payload.new
            if (newRecord) {
              const clientInfo = crmClients.find(c => c.email === newRecord.recipient || c.phone === newRecord.recipient)
              const mapped = {
                id: newRecord.id,
                client: clientInfo ? (clientInfo.business || clientInfo.name) : newRecord.recipient,
                channel: newRecord.channel,
                subject: newRecord.subject || '',
                preview: newRecord.message,
                sentAt: newRecord.timestamp,
                sentBy: newRecord.provider || 'System',
                status: newRecord.status
              }
              setLogs(prev => prev.some(l => l.id === mapped.id) ? prev : [mapped, ...prev])
            }
          }
        )
        .subscribe()
    }

    return () => {
      if (channel) supabase.removeChannel(channel)
    }
  }, [crmClients])
  
  function blankTemplate() {
    return { name: '', channel: 'email', subject: '', body: '', attachments: [] as File[] }
  }

  const [templateForm, setTemplateForm] = useState(blankTemplate())
  const [editTemplateId, setEditTemplateId] = useState<string | null>(null)
  const [deleteTemplateId, setDeleteTemplateId] = useState<string | null>(null)
  const [composePlaceholderValues, setComposePlaceholderValues] = useState<Record<string, string>>({})
  const subjectRef = useRef<HTMLInputElement>(null)
  const bodyRef = useRef<HTMLTextAreaElement>(null)
  const activeTemplateFieldRef = useRef<'subject' | 'body'>('body')

  const handleSend = async () => {
    if (inFlightSendRef.current || sending) return

    const trimmedRecipient = form.recipient.trim()
    if (!trimmedRecipient) {
      toast({ title: 'Recipient required', description: 'Enter a valid email address or WhatsApp phone number.', variant: 'destructive' })
      return
    }

    const isMetaWhatsApp = form.channel === 'whatsapp' && commConfig.waProvider !== 'twilio'
    if (isMetaWhatsApp) {
      const parsedPhone = normalizeWhatsAppNumberClient(trimmedRecipient)
      if (!parsedPhone.ok) {
        toast({ title: 'Invalid WhatsApp Number', description: parsedPhone.error, variant: 'destructive' })
        return
      }

      if (form.waMessageType === 'text' && !form.body.trim()) {
        toast({ title: 'Message text required', description: 'Enter the WhatsApp message body.', variant: 'destructive' })
        return
      }
      if (form.waMessageType === 'template' && !form.waTemplateName.trim()) {
        toast({ title: 'Template name required', description: 'Select or enter an approved Meta template name.', variant: 'destructive' })
        return
      }
      if (form.waMessageType === 'template' && !selectedWaTemplate) {
        toast({ title: 'Sync approved templates', description: 'Select an approved template synced from the connected WhatsApp Business Account.', variant: 'destructive' })
        return
      }
      if (form.waMessageType === 'template' && selectedWaHeaderFormat === 'IMAGE' && !form.waMediaFile) {
        toast({ title: 'Image required', description: 'Select a JPG or PNG image for this template header.', variant: 'destructive' })
        return
      }
      if ((form.waMessageType === 'image' || form.waMessageType === 'document' || form.waMessageType === 'video') && !form.waMediaFile && !form.waMediaUrl.trim()) {
        toast({ title: 'Media required', description: `Upload a file or enter a public HTTPS ${form.waMessageType} URL.`, variant: 'destructive' })
        return
      }

      inFlightSendRef.current = true
      setSending(true)
      const idempotencyKey = pendingIdempotencyKeyRef.current || `comm-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      pendingIdempotencyKeyRef.current = idempotencyKey

      try {
        const matchedClient = crmClients.find(c => c.name === form.client || c.business === form.client) || null
        const resolvedWaBody = resolveTemplatePlaceholders(form.body.trim(), {
          client: matchedClient,
          customVars: composePlaceholderValues,
        })
        if (form.waMessageType !== 'template') {
          const unresolvedWa = extractPlaceholders(resolvedWaBody)
          if (unresolvedWa.length > 0) {
            throw new Error(`Please fill values for placeholders: ${unresolvedWa.map(t => `{${t}}`).join(', ')}`)
          }
        }
        let mediaPayload: any = undefined
        if (form.waMessageType === 'image' || form.waMessageType === 'document' || form.waMessageType === 'video') {
          if (form.waMediaFile) {
            const b64 = await fileToBase64(form.waMediaFile)
            mediaPayload = {
              base64: b64,
              mimeType: form.waMediaFile.type || 'application/octet-stream',
              filename: form.waMediaFile.name,
              caption: resolvedWaBody || undefined,
            }
          } else {
            mediaPayload = {
              url: form.waMediaUrl.trim(),
              filename: form.waMessageType === 'document' ? 'document.pdf' : undefined,
              caption: resolvedWaBody || undefined,
            }
          }
        }

        const parsedBodyParams = form.waBodyParamsText.trim()
          ? form.waBodyParamsText.split(',').map(value => value.trim())
          : []
        const parsedButtonValues = form.waButtonValue.trim()
          ? form.waButtonValue.split(',').map(value => value.trim())
          : []
        if (form.waMessageType === 'template') {
          if (parsedBodyParams.length !== expectedWaBodyParams || parsedBodyParams.some(value => !value)) {
            throw new Error(`Selected template requires exactly ${expectedWaBodyParams} non-empty body parameter${expectedWaBodyParams === 1 ? '' : 's'} in order; provided ${parsedBodyParams.length}.`)
          }
          if (selectedWaHeaderFormat === 'TEXT' && expectedWaHeaderParams > 0) {
            const headerValues = form.waHeaderValue.split(',').map(value => value.trim())
            if (headerValues.length !== expectedWaHeaderParams || headerValues.some(value => !value)) {
              throw new Error(`Selected template requires exactly ${expectedWaHeaderParams} non-empty text header parameter${expectedWaHeaderParams === 1 ? '' : 's'}.`)
            }
          }
          if (parsedButtonValues.length !== expectedWaButtons.length || parsedButtonValues.some(value => !value)) {
            throw new Error(`Selected template requires exactly ${expectedWaButtons.length} non-empty dynamic button parameter${expectedWaButtons.length === 1 ? '' : 's'} in button order.`)
          }
        }

        let templateHeaderMediaId: string | undefined
        if (form.waMessageType === 'template' && selectedWaHeaderFormat === 'IMAGE' && form.waMediaFile) {
          const imageFile = form.waMediaFile
          const extension = imageFile.name.split('.').pop()?.toLowerCase()
          const imageMimeType = imageFile.type || (['jpg', 'jpeg'].includes(extension || '') ? 'image/jpeg' : extension === 'png' ? 'image/png' : '')
          if (!['image/jpeg', 'image/png'].includes(imageMimeType)) {
            throw new Error('Image headers support JPG and PNG files only.')
          }
          if (imageFile.size > 5 * 1024 * 1024) {
            throw new Error('WhatsApp template header images must be 5 MB or smaller.')
          }
          setSendPhase('uploading')
          const uploadRes = await uploadWhatsAppTemplateHeaderMedia({
            template: { name: form.waTemplateName.trim(), language: form.waTemplateLanguage.trim() || 'en_US' },
            to: parsedPhone.digits,
            clientId: matchedClient?.id,
            media: {
              base64: await fileToBase64(imageFile),
              mimeType: imageMimeType,
              filename: imageFile.name,
            },
          })
          if (!uploadRes.ok || !uploadRes.mediaId) {
            throw Object.assign(new Error(uploadRes.error || 'Meta did not return a media ID.'), { diagnostics: uploadRes.diagnostics })
          }
          templateHeaderMediaId = uploadRes.mediaId
        }
        setSendPhase('sending')

        const res = await sendWhatsAppViaEdge({
          to: parsedPhone.digits,
          messageType: form.waMessageType,
          text: form.waMessageType === 'text' ? resolvedWaBody : undefined,
          template: form.waMessageType === 'template'
            ? {
                name: form.waTemplateName.trim(),
                language: form.waTemplateLanguage.trim() || 'en_US',
                category: form.waTemplateCategory || undefined,
                headerParam: selectedWaHeaderFormat === 'IMAGE' && templateHeaderMediaId
                  ? { type: 'image', value: '', mediaId: templateHeaderMediaId }
                  : selectedWaHeaderFormat === 'TEXT' && expectedWaHeaderParams > 0
                    ? { type: 'text', value: form.waHeaderValue.trim() }
                    : ['VIDEO', 'DOCUMENT'].includes(selectedWaHeaderFormat) && form.waHeaderValue.trim()
                      ? { type: selectedWaHeaderFormat.toLowerCase() as 'video' | 'document', value: form.waHeaderValue.trim() }
                      : null,
                bodyParams: parsedBodyParams,
                buttonParams: expectedWaButtons.map((button, index) => ({
                  sub_type: button.sub_type,
                  index: button.index,
                  value: parsedButtonValues[index],
                })),
              }
            : undefined,
          headerMediaMimeType: selectedWaHeaderFormat === 'IMAGE' && form.waMediaFile
            ? form.waMediaFile.type || (['jpg', 'jpeg'].includes(form.waMediaFile.name.split('.').pop()?.toLowerCase() || '') ? 'image/jpeg' : 'image/png')
            : undefined,
          headerMediaFilename: selectedWaHeaderFormat === 'IMAGE' ? form.waMediaFile?.name : undefined,
          media: mediaPayload,
          clientId: matchedClient?.id,
          idempotencyKey,
          allowUnrecordedWindow: form.waAllowUnrecordedWindow,
        })

        if (!res.ok) {
          throw Object.assign(new Error(res.error || 'Meta WhatsApp Cloud API rejected the request'), { diagnostics: res.diagnostics })
        }

        toast({
          title: 'WhatsApp Accepted by Meta',
          description: `Sent to ${res.recipient || parsedPhone.digits}${res.messageId ? ` (wamid: ${res.messageId})` : ''}. Awaiting webhook delivery status.`,
        })

        pendingIdempotencyKeyRef.current = null
        setShowCompose(false)
        setForm({
          client: '',
          recipient: '',
          channel: 'email',
          template: '',
          subject: '',
          body: '',
          attachments: [],
          waMessageType: 'template',
          waTemplateName: 'hello_world',
          waTemplateLanguage: 'en_US',
          waTemplateCategory: '',
          waHeaderType: 'none',
          waHeaderValue: '',
          waBodyParamsText: '',
          waButtonType: 'none',
          waButtonValue: '',
          waMediaUrl: '',
          waMediaFile: null,
          waAllowUnrecordedWindow: false,
        })

        await Promise.all([
          loadWhatsAppInbox(),
          res.conversationId ? loadConversationMessages(res.conversationId) : Promise.resolve(),
          loadEdgeTemplatesAndStatus(),
        ])
        if (res.conversationId) setSelectedConvoId(res.conversationId)
      } catch (err: any) {
        console.error(err)
        toast({
          title: 'WhatsApp Send Failed',
          description: describeWhatsAppError(err),
          variant: 'destructive',
        })
      } finally {
        inFlightSendRef.current = false
        setSending(false)
        setSendPhase('idle')
      }
      return
    }

    // Standard Email / SMS / Twilio path
    const matchedCrmClient = crmClients.find(c => c.name === form.client || c.business === form.client) || null
    const resolvedSubject = resolveTemplatePlaceholders(form.subject, {
      client: matchedCrmClient,
      customVars: composePlaceholderValues,
    })
    const resolvedBody = resolveTemplatePlaceholders(form.body.trim(), {
      client: matchedCrmClient,
      customVars: composePlaceholderValues,
    })

    if (!resolvedBody) {
      toast({ title: 'Fill required fields', description: 'Enter recipient contact and message.', variant: 'destructive' })
      return
    }

    const unresolvedTokens = extractPlaceholders(`${resolvedSubject}\n${resolvedBody}`)
    if (unresolvedTokens.length > 0) {
      toast({
        title: 'Fill Template Placeholders First',
        description: `Please fill values for: ${unresolvedTokens.map(t => `{${t}}`).join(', ')}`,
        variant: 'destructive',
      })
      return
    }

    inFlightSendRef.current = true
    setSending(true)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const token = session?.access_token

      const headers: Record<string, string> = { 'Content-Type': 'application/json' }
      if (token) {
        headers['Authorization'] = `Bearer ${token}`
      }

      const res = await fetch('/api/meetings/send', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          channel: form.channel,
          recipient: trimmedRecipient,
          message: resolvedBody,
          subject: form.channel === 'email' ? resolvedSubject || 'Message from Netgain' : undefined,
        })
      })

      const data = await res.json()
      if (data?.log) {
        const clientInfo = crmClients.find(c => c.email === data.log.recipient || c.phone === data.log.recipient)
        const mapped = {
          id: data.log.id || `local-${Date.now()}`,
          client: form.client || (clientInfo ? (clientInfo.business || clientInfo.name) : data.log.recipient),
          channel: data.log.channel,
          subject: data.log.subject || '',
          preview: data.log.message,
          sentAt: data.log.timestamp || new Date().toISOString(),
          sentBy: data.log.provider || 'System',
          status: data.log.status,
        }
        setLogs(prev => prev.some(l => l.id === mapped.id) ? prev : [mapped, ...prev])
      }

      if (!res.ok) {
        throw new Error(data.error || 'Failed to send message')
      }

      toast({ 
        title: 'Message Sent Successfully', 
        description: `${form.channel.toUpperCase()} sent to ${form.recipient}${data.messageId ? ` (ID: ${String(data.messageId).slice(0, 18)})` : ''}` 
      })
      
      setShowCompose(false)
      setForm({
        client: '',
        recipient: '',
        channel: 'email',
        template: '',
        subject: '',
        body: '',
        attachments: [],
        waMessageType: 'template',
        waTemplateName: 'hello_world',
        waTemplateLanguage: 'en_US',
        waTemplateCategory: '',
        waHeaderType: 'none',
        waHeaderValue: '',
        waBodyParamsText: '',
        waButtonType: 'none',
        waButtonValue: '',
        waMediaUrl: '',
        waMediaFile: null,
        waAllowUnrecordedWindow: false,
      })
    } catch (err: any) {
      console.error(err)
      toast({ 
        title: 'Send Failed', 
        description: err.message || 'There was an error sending the message.', 
        variant: 'destructive' 
      })
    } finally {
      inFlightSendRef.current = false
      setSending(false)
    }
  }

  const handleChannelChange = (newChannel: string) => {
    const clientInfo = crmClients.find(c => c.name === form.client || c.business === form.client)
    const newRecipient = newChannel === 'email' ? clientInfo?.email : clientInfo?.phone
    setForm(f => ({ ...f, channel: newChannel, recipient: newRecipient || '' }))
  }

  const handleTemplateSelect = (templateId: string) => {
    const t = templates.find(t => t.id === templateId)
    if (t) {
      const crmClient = crmClients.find(c => c.name === form.client || c.business === form.client) || null
      const body = resolveTemplatePlaceholders(t.body, { client: crmClient, customVars: composePlaceholderValues })
      const subject = resolveTemplatePlaceholders(t.subject, { client: crmClient, customVars: composePlaceholderValues })
      setForm(f => ({
        ...f,
        template: templateId,
        subject,
        body,
        attachments: (t as any).attachments || [],
        waMessageType: f.channel === 'whatsapp' && f.waMessageType === 'template' ? 'text' : f.waMessageType,
      }))
    }
  }


  const handleCreateTemplate = () => {
    if (!templateForm.name || !templateForm.body) { toast({ title: 'Name and Body are required', variant: 'destructive' }); return }
    if (editTemplateId) {
      setTemplates(templates.map(t => t.id === editTemplateId ? { ...t, ...templateForm } : t))
      setEditTemplateId(null)
      toast({ title: 'Template Updated', description: `Template "${templateForm.name}" has been updated.` })
    } else {
      setTemplates([...templates, { id: `t${Date.now()}`, ...templateForm }])
      toast({ title: 'Template Created', description: `Template "${templateForm.name}" has been saved.` })
    }
    setShowCreateTemplate(false)
    setTemplateForm({ name: '', channel: 'email', subject: '', body: '', attachments: [] })
  }

  const insertPlaceholder = (p: string) => {
    const field = activeTemplateFieldRef.current === 'subject' && templateForm.channel === 'email' ? 'subject' : 'body'
    const el = field === 'subject' ? subjectRef.current : bodyRef.current
    if (el) {
      const start = el.selectionStart ?? (field === 'subject' ? templateForm.subject.length : templateForm.body.length)
      const end = el.selectionEnd ?? start
      setTemplateForm(prev => {
        const currentVal = field === 'subject' ? prev.subject : prev.body
        const updatedVal = currentVal.slice(0, start) + p + currentVal.slice(end)
        return { ...prev, [field]: updatedVal }
      })
      const nextCaret = start + p.length
      requestAnimationFrame(() => {
        el.focus()
        el.setSelectionRange(nextCaret, nextCaret)
      })
    } else {
      setTemplateForm(prev => ({
        ...prev,
        [field]: (field === 'subject' ? prev.subject : prev.body) + p,
      }))
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Communications Center"
        description="Send emails, WhatsApp messages, and track all client communications."
        breadcrumbs={[
          { label: 'Operations' },
          { label: 'Communications' }
        ]}
        primaryAction={{
          label: 'Compose',
          onClick: () => setShowCompose(true),
          icon: Plus,
          variant: 'gold'
        }}
        secondaryActions={
          <Button variant="outline" size="sm" onClick={() => { setEditTemplateId(null); setTemplateForm(blankTemplate()); setShowCreateTemplate(true) }} className="h-9 gap-1.5">
            <Plus className="h-4 w-4" />New Template
          </Button>
        }
      />

      <Tabs defaultValue="inbox">
        <TabsList>
          <TabsTrigger value="inbox">WhatsApp Inbox</TabsTrigger>
          <TabsTrigger value="history">History</TabsTrigger>
          <TabsTrigger value="templates">Templates</TabsTrigger>
        </TabsList>

        <TabsContent value="inbox" className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Left: Conversation Threads */}
            <Card className="lg:col-span-1">
              <CardContent className="p-3 space-y-2">
                <div className="flex items-center justify-between px-1 pb-2 border-b border-border">
                  <p className="text-xs font-semibold text-foreground">Conversations ({waConversations.length})</p>
                  <Button type="button" variant="ghost" size="sm" onClick={loadWhatsAppInbox} className="h-7 px-2 text-xs gap-1">
                    <RefreshCw className="h-3 w-3" />Refresh
                  </Button>
                </div>
                {waConversations.length === 0 ? (
                  <div className="py-10 text-center text-xs text-muted-foreground space-y-2">
                    <MessageSquare className="h-7 w-7 mx-auto opacity-30" />
                    <p>No WhatsApp conversations yet.</p>
                    <p className="text-[11px]">Send an Approved Template or receive a message via webhook to start a thread.</p>
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-[520px] overflow-y-auto">
                    {waConversations.map((c) => {
                      const crmMatch = crmClients.find(cl => cl.id === c.client_id)
                      const lastCustomerMs = c.last_customer_message_at ? new Date(c.last_customer_message_at).getTime() : 0
                      const windowOpen = lastCustomerMs > 0 && (nowMs - lastCustomerMs) <= 24 * 60 * 60 * 1000
                      const isSelected = selectedConvoId === c.id
                      return (
                        <Button
                          key={c.id}
                          type="button"
                          variant="ghost"
                          onClick={() => setSelectedConvoId(c.id)}
                          className={cn(
                            'w-full h-auto justify-start text-left p-2.5 rounded-lg border transition-all flex-col items-stretch gap-1',
                            isSelected ? 'bg-primary/10 border-primary/40' : 'border-transparent hover:bg-muted/40'
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-xs text-foreground truncate">
                              {crmMatch ? `${crmMatch.business || crmMatch.name}` : (c.customer_name || c.customer_phone)}
                            </span>
                            {c.unread_count > 0 && (
                              <Badge variant="success" className="text-[10px] px-1.5 py-0">{c.unread_count}</Badge>
                            )}
                          </div>
                          <p className="text-[11px] text-muted-foreground truncate">{c.last_message_preview || c.customer_phone}</p>
                          <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                            <span className="tabular-nums-lining">{c.customer_phone}</span>
                            <span className={windowOpen ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-amber-600 dark:text-amber-400'}>
                              {windowOpen ? '24h Open' : 'Template Only'}
                            </span>
                          </div>
                        </Button>
                      )
                    })}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Right: Active Conversation & Delivery Status Timeline */}
            <Card className="lg:col-span-2">
              <CardContent className="p-4 flex flex-col h-[580px]">
                {(() => {
                  const activeConvo = waConversations.find(c => c.id === selectedConvoId)
                  if (!activeConvo) {
                    return (
                      <div className="flex-1 flex flex-col items-center justify-center text-center text-muted-foreground text-xs gap-2">
                        <MessageSquare className="h-8 w-8 opacity-30" />
                        <p>Select a WhatsApp conversation or click Compose to message a client.</p>
                      </div>
                    )
                  }
                  const crmMatch = crmClients.find(cl => cl.id === activeConvo.client_id)
                  const lastCustomerMs = activeConvo.last_customer_message_at ? new Date(activeConvo.last_customer_message_at).getTime() : 0
                  const windowOpen = lastCustomerMs > 0 && (nowMs - lastCustomerMs) <= 24 * 60 * 60 * 1000
                  return (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border">
                        <div>
                          <p className="text-sm font-semibold text-foreground">
                            {crmMatch ? (crmMatch.business || crmMatch.name) : (activeConvo.customer_name || activeConvo.customer_phone)}
                          </p>
                          <p className="text-[11px] text-muted-foreground tabular-nums-lining">+{activeConvo.customer_phone}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge variant={windowOpen ? 'success' : 'secondary'} className="text-[10px]">
                            {windowOpen ? '24h Reply Window Open' : 'Outside 24h Window'}
                          </Badge>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 text-xs"
                            onClick={() => {
                              setForm(f => ({
                                ...f,
                                client: crmMatch ? (crmMatch.business || crmMatch.name) : (activeConvo.customer_name || ''),
                                channel: 'whatsapp',
                                recipient: activeConvo.customer_phone,
                                waMessageType: windowOpen ? 'text' : 'template',
                              }))
                              handleLoadMetaTemplates()
                              setShowCompose(true)
                            }}
                          >
                            Send Template / Media
                          </Button>
                        </div>
                      </div>

                      <div className="flex-1 overflow-y-auto py-3 space-y-2.5 pr-1">
                        {waMessages.length === 0 ? (
                          <p className="text-xs text-muted-foreground text-center py-8">No messages recorded in this conversation yet.</p>
                        ) : waMessages.map((m) => {
                          const isOut = m.direction === 'outgoing'
                          return (
                            <div key={m.id} className={cn('flex flex-col max-w-[82%]', isOut ? 'ml-auto items-end' : 'mr-auto items-start')}>
                              <div className={cn(
                                'rounded-xl px-3.5 py-2 text-xs space-y-1 border',
                                isOut
                                  ? 'bg-primary/10 border-primary/25 text-foreground'
                                  : 'bg-muted/50 border-border text-foreground'
                              )}>
                                {m.template_name && (
                                  <Badge variant="outline" className="text-[9px] mb-1">Template: {m.template_name}</Badge>
                                )}
                                <p className="whitespace-pre-wrap break-words">{m.content || `[${m.message_type}]`}</p>
                                {m.error_message && (
                                  <p className="text-[10px] text-red-600 dark:text-red-400 pt-1 border-t border-red-500/20">
                                    Error {m.error_code ? `#${m.error_code}: ` : ''}{m.error_message}
                                  </p>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground mt-0.5 px-1">
                                <span>{formatDateTime(m.message_timestamp)}</span>
                                {isOut && (
                                  <Badge
                                    variant={m.delivery_status === 'failed' ? 'destructive' : m.delivery_status === 'read' ? 'info' : m.delivery_status === 'delivered' ? 'success' : 'secondary'}
                                    className="text-[9px] px-1.5 py-0 capitalize"
                                  >
                                    {m.delivery_status}
                                  </Badge>
                                )}
                              </div>
                            </div>
                          )
                        })}
                      </div>

                      <div className="pt-3 border-t border-border flex items-center gap-2">
                        <Input
                          placeholder={windowOpen ? 'Reply via WhatsApp text...' : 'Outside 24h window — use "Send Template / Media" or type with template'}
                          value={inboxReplyText}
                          disabled={!windowOpen || sendingInboxReply}
                          onChange={(e) => setInboxReplyText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey && windowOpen && inboxReplyText.trim()) {
                              e.preventDefault()
                            }
                          }}
                        />
                        <Button
                          type="button"
                          variant="gold"
                          size="sm"
                          disabled={!windowOpen || !inboxReplyText.trim() || sendingInboxReply}
                          className="h-9 gap-1.5 shrink-0"
                          onClick={async () => {
                            if (sendingInboxReply || !inboxReplyText.trim()) return
                            setSendingInboxReply(true)
                            try {
                              const res = await sendWhatsAppViaEdge({
                                to: activeConvo.customer_phone,
                                messageType: 'text',
                                text: inboxReplyText.trim(),
                                clientId: activeConvo.client_id || undefined,
                                idempotencyKey: `inbox-${activeConvo.id}-${Date.now()}`,
                              })
                              if (!res.ok) throw new Error(res.error || 'Reply failed')
                              setInboxReplyText('')
                              await loadConversationMessages(activeConvo.id)
                              toast({ title: 'WhatsApp Reply Sent', description: `Meta ID: ${res.messageId}` })
                            } catch (err: any) {
                              toast({ title: 'Reply Failed', description: err?.message || 'Error sending reply', variant: 'destructive' })
                            } finally {
                              setSendingInboxReply(false)
                            }
                          }}
                        >
                          {sendingInboxReply ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                          Reply
                        </Button>
                      </div>
                    </>
                  )
                })()}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="history" className="space-y-4">
          <div className="relative"><Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" /><Input className="pl-9" placeholder="Search communications..." value={search} onChange={e => setSearch(e.target.value)} /></div>
            {loadingLogs ? (
              <div className="py-12 text-center text-muted-foreground">
                <Loader2 className="h-8 w-8 mx-auto mb-2 animate-spin text-gold" />
                <p>Loading communication history...</p>
              </div>
            ) : logs.length === 0 ? (
              <div className="py-12 text-center text-muted-foreground">
                <History className="h-8 w-8 mx-auto mb-2 opacity-30" />
                <p>No communications history found</p>
              </div>
            ) : logs.filter(c => c.client.toLowerCase().includes(search.toLowerCase()) || c.preview.toLowerCase().includes(search.toLowerCase()) || (c.subject && c.subject.toLowerCase().includes(search.toLowerCase()))).map(c => {
              const Icon = channelIcon[c.channel] || MessageSquare
              const colors = channelColor[c.channel] || ''
              return (
                <Card key={c.id} className="hover:border-gold/20 transition-all">
                  <CardContent className="p-4">
                    <div className="flex items-start gap-3">
                      <div className={`rounded-lg p-2 shrink-0 ${colors}`}><Icon className="h-4 w-4" /></div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-semibold text-sm">{c.client}</p>
                          <p className="text-xs text-muted-foreground">{formatDateTime(c.sentAt)}</p>
                        </div>
                        {c.subject && <p className="text-sm mt-0.5">{c.subject}</p>}
                        <p className="text-xs text-muted-foreground mt-0.5 truncate">{c.preview}</p>
                        <div className="flex items-center gap-2 mt-1">
                          <Badge variant={c.channel === 'email' ? 'info' : c.channel === 'whatsapp' ? 'success' : 'secondary'} className="text-[10px]">{c.channel}</Badge>
                          <span className="text-xs text-muted-foreground">by {c.sentBy}</span>
                          <span className={cn(
                            "text-[10px] px-1.5 py-0.5 rounded font-medium capitalize",
                            c.status === 'failed' ? "bg-red-500/10 text-red-400 border border-red-500/20" : "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                          )}>
                            {c.status || 'sent'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )
            })}
        </TabsContent>

        <TabsContent value="templates" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {templates.map(t => {
              const Icon = channelIcon[t.channel] || MessageSquare
              const colors = channelColor[t.channel] || ''
              return (
                <Card key={t.id} className="hover:border-gold/20 transition-all">
                  <CardContent className="p-5">
                    <div className="flex items-start gap-3">
                      <div className={`rounded-lg p-2 shrink-0 ${colors}`}><Icon className="h-4 w-4" /></div>
                      <div className="flex-1">
                        <p className="font-semibold text-sm">{t.name}</p>
                        <Badge variant="outline" className="text-[10px] mt-1">{t.channel}</Badge>
                        {t.subject && <p className="text-xs text-muted-foreground mt-2 truncate">{t.subject}</p>}
                        <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{t.body.slice(0, 80)}...</p>
                        <div className="flex items-center gap-2 mt-3">
                          <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => {
                            const clientInfo = crmClients.find(c => c.name === form.client || c.business === form.client) || null
                            const defaultRecipient = t.channel === 'email' ? clientInfo?.email : clientInfo?.phone
                            const resolvedSub = resolveTemplatePlaceholders(t.subject, { client: clientInfo, customVars: composePlaceholderValues })
                            const resolvedBody = resolveTemplatePlaceholders(t.body, { client: clientInfo, customVars: composePlaceholderValues })
                            setForm(f => ({
                              ...f,
                              template: t.id,
                              subject: resolvedSub,
                              body: resolvedBody,
                              channel: t.channel,
                              recipient: defaultRecipient || '',
                              attachments: (t as any).attachments || [],
                              waMessageType: t.channel === 'whatsapp' ? 'text' : f.waMessageType,
                            }))
                            setShowCompose(true)
                          }}>Use Template</Button>
                          <Button variant="ghost" size="icon" aria-label="Action" className="h-7 w-7 text-muted-foreground hover:text-foreground" onClick={() => { setTemplateForm({ name: t.name, channel: t.channel, subject: t.subject, body: t.body, attachments: (t as any).attachments || [] }); setEditTemplateId(t.id); setShowCreateTemplate(true) }}>
                            <Edit className="h-3.5 w-3.5" />
                          </Button>
                          <Button variant="ghost" size="icon" aria-label="Action" className="h-7 w-7 text-muted-foreground hover:text-red-400" onClick={() => setDeleteTemplateId(t.id)}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )
            })}
          </div>
        </TabsContent>
      </Tabs>

      <Dialog open={showCompose} onOpenChange={setShowCompose}>
        <DialogContent className="max-w-2xl max-h-[90vh] flex flex-col p-0 gap-0 overflow-hidden">
          <DialogHeader className="px-6 pt-5 pb-3 border-b border-border shrink-0">
            <DialogTitle>Compose Message</DialogTitle>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
              <div className="space-y-1.5">
                <Label>Client *</Label>
                <ClientAutocomplete
                  placeholder="Company / Contact"
                  value={form.client}
                  onChange={v => setForm({ ...form, client: v })}
                  onSelect={client => {
                    const businessName = client.business || client.name
                    const defaultRecipient = form.channel === 'email' ? client.email || '' : client.phone || ''

                    let updatedBody = resolveTemplatePlaceholders(form.body, { client, customVars: composePlaceholderValues })
                    let updatedSubject = resolveTemplatePlaceholders(form.subject, { client, customVars: composePlaceholderValues })
                    if (form.template) {
                      const t = templates.find(temp => temp.id === form.template)
                      if (t) {
                        updatedBody = resolveTemplatePlaceholders(t.body, { client, customVars: composePlaceholderValues })
                        updatedSubject = resolveTemplatePlaceholders(t.subject, { client, customVars: composePlaceholderValues })
                      }
                    }

                    setForm(f => ({
                      ...f,
                      client: businessName,
                      recipient: defaultRecipient,
                      body: updatedBody,
                      subject: updatedSubject
                    }))
                  }}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Channel</Label>
                <Select value={form.channel} onValueChange={handleChannelChange}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="email">Email</SelectItem>
                    <SelectItem value="whatsapp">WhatsApp</SelectItem>
                    <SelectItem value="sms">SMS</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Recipient *</Label>
              <Input
                placeholder={form.channel === 'email' ? 'email@example.com' : '919876543210 (international digits)'}
                value={form.recipient}
                onChange={e => setForm({...form, recipient: e.target.value})}
              />
              {form.channel === 'whatsapp' && form.recipient.trim() && (() => {
                const parsed = normalizeWhatsAppNumberClient(form.recipient)
                if (!parsed.ok) {
                  return <p className="text-[11px] text-red-600 dark:text-red-400">{parsed.error}</p>
                }
                const matchedConvo = waConversations.find(c => c.customer_phone === parsed.digits)
                const lastMs = matchedConvo?.last_customer_message_at ? new Date(matchedConvo.last_customer_message_at).getTime() : 0
                const inWindow = lastMs > 0 && (nowMs - lastMs) <= 24 * 60 * 60 * 1000
                return (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-0.5">
                    <span className="text-muted-foreground">Formatted for Meta: <strong className="text-foreground tabular-nums-lining">{parsed.digits}</strong></span>
                    <span className={inWindow ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-amber-600 dark:text-amber-400'}>
                      {inWindow ? '✓ 24h reply window open' : '○ Outside 24h window (Template required)'}
                    </span>
                  </div>
                )
              })()}
            </div>

            {form.channel === 'whatsapp' && commConfig.waProvider !== 'twilio' ? (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between min-h-[22px]">
                      <Label>WhatsApp Message Type</Label>
                    </div>
                    <Select
                      value={form.waMessageType}
                      onValueChange={(v) => {
                        const nextType = v as WhatsAppOutboundType
                        setForm({ ...form, waMessageType: nextType })
                        if (nextType === 'template' && waTemplates.length === 0) {
                          handleLoadMetaTemplates()
                        }
                      }}
                    >
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="template">Approved Template</SelectItem>
                        <SelectItem value="text">Text Message (24h Window)</SelectItem>
                        <SelectItem value="image">Image Media (24h Window)</SelectItem>
                        <SelectItem value="document">Document PDF/File (24h Window)</SelectItem>
                        <SelectItem value="video">Video Media (24h Window)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {form.waMessageType === 'template' ? (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 min-h-[22px]">
                        <Label className="truncate">Approved Meta Templates</Label>
                        <Button type="button" variant="ghost" size="sm" onClick={handleLoadMetaTemplates} disabled={loadingWaTemplates} className="h-5 px-1.5 text-[10px] shrink-0 gap-1">
                          <RefreshCw className={cn('h-2.5 w-2.5', loadingWaTemplates && 'animate-spin')} />
                          {loadingWaTemplates ? 'Syncing...' : 'Sync Meta'}
                        </Button>
                      </div>
                      <Select
                        value={`${form.waTemplateName}::${form.waTemplateLanguage}`}
                        onValueChange={(val) => {
                          const found = waTemplates.find(t => `${t.name}::${t.language}` === val)
                          if (!found) return
                          const headerFormat = String(getWaTemplateComponent(found, 'HEADER')?.format || '').toLowerCase()
                          setForm(f => ({
                            ...f,
                            waTemplateName: found.name,
                            waTemplateLanguage: found.language,
                            waTemplateCategory: found.category || '',
                            waHeaderType: ['text', 'image', 'document', 'video'].includes(headerFormat) ? headerFormat as any : 'none',
                            waHeaderValue: '',
                            waBodyParamsText: '',
                            waButtonValue: '',
                            waMediaFile: null,
                          }))
                        }}
                      >
                        <SelectTrigger><SelectValue placeholder="Choose template..." /></SelectTrigger>
                        <SelectContent>
                          {waTemplates.some(t => t.name === 'hello_world' && t.language === 'en_US') && <SelectItem value="hello_world::en_US">hello_world (en_US)</SelectItem>}
                          {waTemplates.filter(t => t.name !== 'hello_world').map(t => (
                            <SelectItem key={`${t.name}-${t.language}`} value={`${t.name}::${t.language}`}>
                              {t.name} ({t.language}{t.category ? ` · ${t.category}` : ''})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between min-h-[22px]">
                        <Label>Saved Template (optional)</Label>
                      </div>
                      <Select value={form.template} onValueChange={handleTemplateSelect}>
                        <SelectTrigger><SelectValue placeholder="Choose saved template..." /></SelectTrigger>
                        <SelectContent>
                          {templates.map(t => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </div>

                {form.waMessageType === 'template' ? (
                  <div className="rounded-lg border border-border bg-muted/30 p-3.5 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label className="text-xs">Selected Approved Template</Label>
                        <Input value={form.waTemplateName} readOnly />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">Language Code</Label>
                        <Input value={form.waTemplateLanguage} readOnly />
                      </div>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Body Parameters ({expectedWaBodyParams} required, in variable order)</Label>
                      <Input
                        placeholder={expectedWaBodyParams ? 'Comma-separated values in variable order' : 'This template has no body parameters'}
                        value={form.waBodyParamsText}
                        onChange={e => setForm({ ...form, waBodyParamsText: e.target.value })}
                        disabled={!expectedWaBodyParams}
                      />
                    </div>
                    {selectedWaHeaderFormat === 'TEXT' && expectedWaHeaderParams > 0 && (
                      <div className="space-y-1">
                        <Label className="text-xs">Text Header Parameters ({expectedWaHeaderParams} required)</Label>
                        <Input placeholder="Comma-separated values in variable order" value={form.waHeaderValue} onChange={e => setForm({ ...form, waHeaderValue: e.target.value })} />
                      </div>
                    )}
                    {['VIDEO', 'DOCUMENT'].includes(selectedWaHeaderFormat) && (
                      <div className="space-y-1">
                        <Label className="text-xs">{selectedWaHeaderFormat} Header HTTPS URL</Label>
                        <Input placeholder="https://..." value={form.waHeaderValue} onChange={e => setForm({ ...form, waHeaderValue: e.target.value })} />
                      </div>
                    )}
                    {selectedWaHeaderFormat === 'IMAGE' && (
                      <div className="space-y-2 rounded-md border border-border bg-background/70 p-3">
                        <div className="flex items-center justify-between gap-3">
                          <Label className="text-xs">Image Header *</Label>
                          <span className="text-[11px] text-muted-foreground">JPG or PNG, up to 5 MB</span>
                        </div>
                        <Input
                          ref={waImageInputRef}
                          type="file"
                          accept="image/jpeg,image/png,.jpg,.jpeg,.png"
                          onChange={event => {
                            const file = event.target.files?.[0]
                            if (!file) return
                            const extension = file.name.split('.').pop()?.toLowerCase()
                            const validType = file.type
                              ? ['image/jpeg', 'image/png'].includes(file.type)
                              : ['jpg', 'jpeg', 'png'].includes(extension || '')
                            if (!validType) {
                              toast({ title: 'Unsupported image format', description: 'Choose a JPG or PNG image.', variant: 'destructive' })
                              event.target.value = ''
                              return
                            }
                            if (file.size === 0) {
                              toast({ title: 'Empty image file', description: 'Choose an image file that contains data.', variant: 'destructive' })
                              event.target.value = ''
                              return
                            }
                            if (file.size > 5 * 1024 * 1024) {
                              toast({ title: 'Image is too large', description: 'WhatsApp template header images must be 5 MB or smaller.', variant: 'destructive' })
                              event.target.value = ''
                              return
                            }
                            setForm(current => ({ ...current, waMediaFile: file }))
                          }}
                        />
                        {form.waMediaFile && (
                          <div className="flex items-start gap-3">
                            {waImagePreview && <img src={waImagePreview} alt="Selected WhatsApp template header" className="h-20 w-20 rounded border border-border object-cover" />}
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-medium">{form.waMediaFile.name}</p>
                              <p className="text-[11px] text-muted-foreground">{formatFileSize(form.waMediaFile.size)}</p>
                            </div>
                            <Button type="button" variant="outline" size="sm" className="h-7" onClick={() => {
                              setForm(current => ({ ...current, waMediaFile: null }))
                              if (waImageInputRef.current) waImageInputRef.current.value = ''
                            }}>Remove</Button>
                          </div>
                        )}
                      </div>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label className="text-xs">Dynamic Button Parameters ({expectedWaButtons.length} required)</Label>
                        <Input
                          placeholder={expectedWaButtons.length ? 'Comma-separated values in button order' : 'This template has no dynamic button parameters'}
                          value={form.waButtonValue}
                          onChange={e => setForm({ ...form, waButtonValue: e.target.value })}
                          disabled={!expectedWaButtons.length}
                        />
                      </div>
                    </div>
                  </div>
                ) : (
                  <>
                    {(form.waMessageType === 'image' || form.waMessageType === 'document' || form.waMessageType === 'video') && (
                      <div className="rounded-lg border border-border bg-muted/30 p-3.5 space-y-2.5">
                        <div className="space-y-1">
                          <Label className="text-xs">Public HTTPS Media URL</Label>
                          <Input
                            placeholder="https://example.com/file.pdf"
                            value={form.waMediaUrl}
                            onChange={e => setForm({ ...form, waMediaUrl: e.target.value })}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">Or Upload Media File (uploaded directly via Meta Media API)</Label>
                          <Input
                            type="file"
                            accept={form.waMessageType === 'image' ? 'image/*' : form.waMessageType === 'video' ? 'video/*' : '.pdf,.doc,.docx,.xls,.xlsx,.png,.jpg'}
                            onChange={e => setForm({ ...form, waMediaFile: e.target.files?.[0] || null })}
                          />
                          {form.waMediaFile && <p className="text-[11px] text-muted-foreground">Selected: {form.waMediaFile.name}</p>}
                        </div>
                      </div>
                    )}
                    <div className="space-y-1.5">
                      <Label>{form.waMessageType === 'text' ? 'Message *' : 'Caption (optional)'}</Label>
                      <Textarea className="h-28 resize-none" placeholder="Type your WhatsApp message..." value={form.body} onChange={e => setForm({ ...form, body: e.target.value })} />
                    </div>
                    {(() => {
                      const waPlaceholders = extractPlaceholders(form.body)
                      if (waPlaceholders.length === 0) return null
                      return (
                        <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 p-3 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">Fill Template Placeholders</p>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-6 text-[11px]"
                              onClick={() => {
                                const crmMatch = crmClients.find(c => c.name === form.client || c.business === form.client) || null
                                setForm(f => ({
                                  ...f,
                                  body: resolveTemplatePlaceholders(f.body, { client: crmMatch, customVars: composePlaceholderValues }),
                                }))
                              }}
                            >
                              Apply to Message
                            </Button>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {waPlaceholders.map(key => (
                              <div key={key} className="space-y-1">
                                <Label className="text-[11px] font-mono">{`{${key}}`}</Label>
                                <Input
                                  className="h-8 text-xs"
                                  placeholder={`Enter ${key}`}
                                  value={composePlaceholderValues[key] || ''}
                                  onChange={e => setComposePlaceholderValues(prev => ({ ...prev, [key]: e.target.value }))}
                                />
                              </div>
                            ))}
                          </div>
                        </div>
                      )
                    })()}
                    <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/20 px-3 py-2.5">
                      <div>
                        <Label className="text-xs">Allow pre-webhook 24h window</Label>
                        <p className="text-[10px] text-muted-foreground">Only enable if the customer replied to your number within 24h before webhooks were enabled; otherwise Meta rejects outside-window text (#131047).</p>
                      </div>
                      <Switch
                        checked={form.waAllowUnrecordedWindow}
                        onCheckedChange={(checked) => setForm({ ...form, waAllowUnrecordedWindow: checked })}
                      />
                    </div>
                  </>
                )}
              </>
            ) : (
              <>
                <div className="space-y-1.5"><Label>Template (optional)</Label><Select value={form.template} onValueChange={handleTemplateSelect}><SelectTrigger><SelectValue placeholder="Choose a template..." /></SelectTrigger><SelectContent>{templates.map(t => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}</SelectContent></Select></div>
                {form.channel === 'email' && <div className="space-y-1.5"><Label>Subject</Label><Input placeholder="Email subject..." value={form.subject} onChange={e => setForm({...form, subject: e.target.value})} /></div>}
                <div className="space-y-1.5">
                  <Label>Message *</Label>
                  <Textarea className="h-32 resize-none" placeholder="Type your message... Use {ClientName}, {Date}, {Amount} as placeholders." value={form.body} onChange={e => setForm({...form, body: e.target.value})} />
                </div>
                {(() => {
                  const foundPlaceholders = extractPlaceholders(`${form.subject}\n${form.body}`)
                  if (foundPlaceholders.length === 0) return null
                  return (
                    <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">Fill Template Placeholders</p>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-6 text-[11px]"
                          onClick={() => {
                            const crmMatch = crmClients.find(c => c.name === form.client || c.business === form.client) || null
                            setForm(f => ({
                              ...f,
                              subject: resolveTemplatePlaceholders(f.subject, { client: crmMatch, customVars: composePlaceholderValues }),
                              body: resolveTemplatePlaceholders(f.body, { client: crmMatch, customVars: composePlaceholderValues }),
                            }))
                          }}
                        >
                          Apply to Draft
                        </Button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {foundPlaceholders.map(key => (
                          <div key={key} className="space-y-1">
                            <Label className="text-[11px] font-mono">{`{${key}}`}</Label>
                            <Input
                              className="h-8 text-xs"
                              placeholder={`Enter ${key}`}
                              value={composePlaceholderValues[key] || ''}
                              onChange={e => setComposePlaceholderValues(prev => ({ ...prev, [key]: e.target.value }))}
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  )
                })()}
                <div className="space-y-1.5">
                  <Label>Attachments</Label>
                  <Input type="file" multiple onChange={e => setForm({...form, attachments: Array.from(e.target.files || [])})} />
                  {form.attachments.length > 0 && <p className="text-xs text-muted-foreground mt-1">{form.attachments.length} file(s) attached</p>}
                </div>
              </>
            )}
            {(() => {
              const isConfigured = form.channel === 'whatsapp'
                ? (commConfig.waProvider === 'twilio' ? commConfig.waConfigured : Boolean(waEdgeStatus?.secrets?.isReadyToSend || commConfig.waConfigured))
                : form.channel === 'sms'
                  ? commConfig.smsConfigured
                  : commConfig.emailConfigured
              const providerName = form.channel === 'whatsapp'
                ? (commConfig.waProvider === 'twilio' ? 'Twilio WhatsApp' : `Meta Cloud API (Edge Function${waEdgeStatus?.secrets?.graphApiVersion ? ` ${waEdgeStatus.secrets.graphApiVersion}` : ''})`)
                : form.channel === 'sms'
                  ? commConfig.smsProvider.toUpperCase()
                  : commConfig.emailProvider.toUpperCase()
              if (!commConfig.loaded) {
                return <p className="text-xs text-muted-foreground">Checking channel configuration...</p>
              }
              return isConfigured ? (
                <div className="flex items-center gap-2 text-xs text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 rounded-md px-3 py-2">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  <span>Live sending active via <strong>{providerName}</strong>.</span>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2 text-xs text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/20 rounded-md px-3 py-2">
                  <span className="flex items-center gap-2"><AlertCircle className="h-3.5 w-3.5 shrink-0" />{providerName} requires Supabase Edge Function secrets or deployment.</span>
                  <Link href="/settings?tab=comms" className="underline font-medium shrink-0">View Status in Settings</Link>
                </div>
              )
            })()}
          </div>
          <DialogFooter className="px-6 py-3.5 border-t border-border shrink-0 bg-background/80">
            <Button variant="outline" onClick={() => setShowCompose(false)} disabled={sending}>Cancel</Button>
            <Button variant="gold" onClick={handleSend} disabled={sending} className="gap-1.5">
              {sending ? (
                <><Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />{sendPhase === 'uploading' ? 'Uploading image...' : 'Sending...'}</>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" />
                  {form.channel === 'email' ? 'Send Email' : form.channel === 'whatsapp' ? 'Send WhatsApp' : 'Send SMS'}
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showCreateTemplate} onOpenChange={(open) => { setShowCreateTemplate(open); if(!open) setEditTemplateId(null) }}>
        <DialogContent className="max-w-2xl max-h-[90vh] flex flex-col p-0 gap-0 overflow-hidden">
          <DialogHeader className="px-6 pt-5 pb-3 border-b border-border shrink-0">
            <DialogTitle>{editTemplateId ? 'Edit Template' : 'Create New Template'}</DialogTitle>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
              <div className="space-y-1.5"><Label>Template Name *</Label><Input placeholder="e.g. Welcome Email" value={templateForm.name} onChange={e => setTemplateForm({...templateForm, name: e.target.value})} /></div>
              <div className="space-y-1.5"><Label>Default Channel</Label><Select value={templateForm.channel} onValueChange={v => setTemplateForm({...templateForm, channel: v})}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="email">Email</SelectItem><SelectItem value="whatsapp">WhatsApp</SelectItem><SelectItem value="sms">SMS</SelectItem></SelectContent></Select></div>
            </div>
            {templateForm.channel === 'email' && (
              <div className="space-y-1.5">
                <Label>Subject</Label>
                <Input
                  ref={subjectRef}
                  onFocus={() => { activeTemplateFieldRef.current = 'subject' }}
                  placeholder="Email subject... (supports {Placeholders})"
                  value={templateForm.subject}
                  onChange={e => setTemplateForm({...templateForm, subject: e.target.value})}
                />
              </div>
            )}
            <div className="space-y-1.5">
              <Label>Template Body *</Label>
              <Textarea
                ref={bodyRef}
                onFocus={() => { activeTemplateFieldRef.current = 'body' }}
                className="h-32 resize-y"
                placeholder="Type your template... Use {Placeholders}."
                value={templateForm.body}
                onChange={e => setTemplateForm({...templateForm, body: e.target.value})}
              />
              <div className="text-[10px] text-muted-foreground pt-1 flex flex-wrap items-center gap-1.5">
                <span>Click to insert at cursor:</span>
                {TEMPLATE_PLACEHOLDERS.map(p => (
                  <Button
                    type="button"
                    key={p}
                    variant="ghost"
                    size="sm"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => insertPlaceholder(p)}
                    className="h-auto p-0 hover:bg-transparent hover:opacity-80"
                  >
                    <Badge variant="secondary" className="text-[10px] px-1.5 py-0.5 font-mono font-normal cursor-pointer border border-border bg-muted/60 text-foreground hover:bg-muted">
                      {p}
                    </Badge>
                  </Button>
                ))}
              </div>
            </div>
            {templateForm.body.trim() && (() => {
              const detected = extractPlaceholders(`${templateForm.subject}\n${templateForm.body}`)
              if (detected.length === 0) return null
              const sampleSubject = templateForm.channel === 'email' && templateForm.subject
                ? resolveTemplatePlaceholders(templateForm.subject, { useSamples: true })
                : ''
              const sampleBody = resolveTemplatePlaceholders(templateForm.body, { useSamples: true })
              return (
                <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-foreground">Live Placeholder Preview</span>
                    <span className="text-[10px] text-emerald-600 dark:text-emerald-400">
                      {detected.length} active placeholder{detected.length > 1 ? 's' : ''}: {detected.map(k => `{${k}}`).join(', ')}
                    </span>
                  </div>
                  {sampleSubject && (
                    <p className="text-[11px] font-medium text-foreground">Subject: {sampleSubject}</p>
                  )}
                  <p className="text-[11px] text-muted-foreground whitespace-pre-wrap break-words bg-background/60 rounded border border-border p-2">
                    {sampleBody}
                  </p>
                </div>
              )
            })()}
            <div className="space-y-1.5">
              <Label>Default Attachments</Label>
              <Input type="file" multiple onChange={e => setTemplateForm({...templateForm, attachments: Array.from(e.target.files || [])})} />
              {templateForm.attachments.length > 0 && <p className="text-xs text-muted-foreground mt-1">{templateForm.attachments.length} file(s) attached</p>}
            </div>
          </div>
          <DialogFooter className="px-6 py-3.5 border-t border-border shrink-0 bg-background/80">
            <Button variant="outline" onClick={() => setShowCreateTemplate(false)}>Cancel</Button>
            <Button variant="gold" onClick={handleCreateTemplate}>{editTemplateId ? 'Save Changes' : 'Save Template'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTemplateId} onOpenChange={(open) => !open && setDeleteTemplateId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Template?</AlertDialogTitle>
            <AlertDialogDescription>This action cannot be undone. This will permanently delete the communication template.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive hover:bg-destructive/90 text-destructive-foreground" onClick={() => { setTemplates(templates.filter(t => t.id !== deleteTemplateId)); setDeleteTemplateId(null); toast({title:'Template Deleted'}) }}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
