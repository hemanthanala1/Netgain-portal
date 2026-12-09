'use client'

import { useRef, useState } from 'react'
import useSWR from 'swr'
import {
  ChevronRight, Cloud, Download, FileText, HelpCircle, History,
  Inbox, Loader2, Send,
} from 'lucide-react'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { useConfirmDialog } from '@/components/ui/confirm-dialog'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/hooks/use-toast'
import { cn, formatDate } from '@/lib/utils'
import type { ClientNotification, ClientPortalSession, ClientProject, SectionFetchState } from './types'
import { SectionErrorBanner, SectionLoadingState } from './section-feedback'

interface SupportSectionProps {
  visible: boolean
  session: ClientPortalSession | null
  projects: ClientProject[]
  tickets: ClientNotification[]
  notificationsState: SectionFetchState
  selectedTicket: ClientNotification | null
  setSelectedTicket: (ticket: ClientNotification | null) => void
  isSubmitModalOpen: boolean
  setIsSubmitModalOpen: (open: boolean) => void
  onRefreshNotifications: () => Promise<void>
}

export function SupportSection({
  visible,
  session,
  projects,
  tickets,
  notificationsState,
  selectedTicket,
  setSelectedTicket,
  isSubmitModalOpen,
  setIsSubmitModalOpen,
  onRefreshNotifications,
}: SupportSectionProps) {
  const { toast } = useToast()
  const { confirm: confirmDialog, ConfirmDialog } = useConfirmDialog()

  const {
    data: ticketMessagesRes,
    isLoading: loadingMessages,
    mutate: mutateTicketMessages,
  } = useSWR(
    selectedTicket?.id ? ['client_ticket_messages', selectedTicket.id] : null,
    async ([, ticketId]: [string, string]) => {
      const response = await fetch(`/api/client/notifications?ticketId=${encodeURIComponent(ticketId)}`, { cache: 'no-store' })
      const json = await response.json()
      return !json.error && Array.isArray(json.data) ? json.data : []
    },
    { refreshInterval: 15000, revalidateOnFocus: true }
  )
  const chatMessages: any[] = ticketMessagesRes || []
  const fetchTicketMessages = async () => { await mutateTicketMessages() }
  const replyAttempt = useRef<{ fingerprint: string; id: string; attachments: any[] } | null>(null)
  const [chatInput, setChatInput] = useState('')
  const [chatFiles, setChatFiles] = useState<File[]>([])
  const [sendingMessage, setSendingMessage] = useState(false)
  const [activeTicketTab, setActiveTicketTab] = useState<string>('open')

  const [newTicketType, setNewTicketType] = useState('general')
  const [newTicketProjectId, setNewTicketProjectId] = useState('none')
  const [newTicketPriority, setNewTicketPriority] = useState('medium')
  const [newTicketSubject, setNewTicketSubject] = useState('')
  const [newTicketDescription, setNewTicketDescription] = useState('')
  const [newTicketFiles, setNewTicketFiles] = useState<File[]>([])
  const [submittingAction, setSubmittingAction] = useState(false)

  // Ticket messages automatically load and poll via useSWR when selectedTicket?.id is present.

  const handleClientSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newTicketSubject.trim() || !newTicketDescription.trim()) return
    setSubmittingAction(true)
    try {
      const targetProjId = newTicketProjectId === 'none' ? null : newTicketProjectId
      const uploadedAttachments: any[] = []
      if (newTicketFiles.length && !targetProjId) throw new Error('Select a project to attach files.')
      if (newTicketFiles.length > 0) {
        for (const file of newTicketFiles) {
          const formData = new FormData()
          formData.append('file', file)
          formData.append('projectId', targetProjId || '')
          formData.append('category', 'Support')
          formData.append('uploadedBy', session?.name || 'Client')

          const res = await fetch('/api/project-files/upload', { method: 'POST', body: formData })
          const data = await res.json()
          if (!res.ok || !data.url) throw new Error(data.error || 'Attachment upload failed. Select a project for attachments.')
          uploadedAttachments.push({ name: file.name, url: data.url, provider: 'internal' })
        }
      }

      const response = await fetch('/api/client/support', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create',
          title: newTicketSubject.trim(),
          message: newTicketDescription.trim(),
          priority: newTicketPriority,
          projectId: targetProjId,
          requestType: newTicketType,
          attachments: uploadedAttachments,
        }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Unable to create ticket')
      toast({ title: 'Support Ticket Raised', description: 'Your request is available to our support team.' })

      setIsSubmitModalOpen(false)
      setNewTicketSubject('')
      setNewTicketDescription('')
      setNewTicketFiles([])
      setNewTicketProjectId('none')
      await onRefreshNotifications()
    } catch (err: any) {
      toast({ title: 'Error raising ticket', description: err.message, variant: 'destructive' })
    } finally {
      setSubmittingAction(false)
    }
  }

  const handleClientSendReply = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedTicket || (!chatInput.trim() && chatFiles.length === 0)) return
    setSendingMessage(true)
    try {
      const fingerprint = JSON.stringify([selectedTicket.id, chatInput.trim(), chatFiles.map(file => [file.name, file.size, file.lastModified])])
      if (replyAttempt.current?.fingerprint !== fingerprint) {
        replyAttempt.current = { fingerprint, id: crypto.randomUUID(), attachments: [] }
      }
      const uploadedAttachments: any[] = replyAttempt.current.attachments
      if (chatFiles.length && !selectedTicket?.project_id) throw new Error('Attachments require a request linked to a project.')
      if (chatFiles.length > uploadedAttachments.length) {
        for (const file of chatFiles.slice(uploadedAttachments.length)) {
          const formData = new FormData()
          formData.append('file', file)
          formData.append('projectId', selectedTicket?.project_id || '')
          formData.append('category', 'Support')
          formData.append('uploadedBy', session?.name || 'Client')

          const res = await fetch('/api/project-files/upload', { method: 'POST', body: formData })
          const data = await res.json()
          if (!res.ok || !data.url) throw new Error(data.error || 'Attachment upload failed. Select a project for attachments.')
          uploadedAttachments.push({ name: file.name, url: data.url, provider: 'internal' })
        }
      }

      const response = await fetch('/api/client/support', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reply',
          requestId: replyAttempt.current.id,
          ticketId: selectedTicket.id,
          message: chatInput.trim(),
          attachments: uploadedAttachments,
        }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Unable to send reply')
      replyAttempt.current = null
      const sentText = chatInput.trim()
      setChatInput('')
      setChatFiles([])
      setSelectedTicket({ ...selectedTicket, reply: sentText, status: result.status })
      await fetchTicketMessages()
      await onRefreshNotifications()
    } catch (err: any) {
      toast({ title: 'Reply Failed', description: err.message, variant: 'destructive' })
    } finally {
      setSendingMessage(false)
    }
  }

  const handleClientCloseTicket = async () => {
    if (!selectedTicket) return
    const confirmed = await confirmDialog({
      title: 'Close Support Request',
      description: 'Are you sure you want to close this support request?',
      confirmText: 'Close Request',
      variant: 'destructive',
    })
    if (!confirmed) return
    try {
      const response = await fetch('/api/client/support', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'close', ticketId: selectedTicket.id }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Unable to close ticket')
      setSelectedTicket({ ...selectedTicket, status: 'closed' })
      toast({ title: 'Request Closed', description: 'Your request has been successfully closed.' })
      await onRefreshNotifications()
    } catch (err: any) {
      toast({ title: 'Action Failed', description: err.message, variant: 'destructive' })
    }
  }

  return (
    <>
      {visible && (
        notificationsState.error ? (
          <SectionErrorBanner message={notificationsState.error} onRetry={notificationsState.onRetry} />
        ) : notificationsState.loading && tickets.length === 0 ? (
          <SectionLoadingState label="Loading support requests..." />
        ) : (
          <div className="p-4 sm:p-6 space-y-6 sm:space-y-8 max-w-5xl">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
              <div>
                <h1 className="text-xl font-bold text-foreground">Support Center</h1>
                <p className="text-xs text-muted-foreground mt-1">Raise bug reports, request design revisions, or check status of existing requests.</p>
              </div>
              <Button
                variant="gold"
                size="sm"
                onClick={() => {
                  setNewTicketType('general')
                  setIsSubmitModalOpen(true)
                }}
                className="font-bold text-xs gap-1.5 w-full sm:w-auto"
              >
                <HelpCircle className="h-4 w-4" /> Raise General Ticket
              </Button>
            </div>

            <div className="space-y-3">
              <h2 className="text-xs font-bold text-primary uppercase tracking-wider">Quick Request Categories</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {[
                  { type: 'bug', label: 'Report Bug', emoji: '🐞', color: 'border-red-500/20 hover:border-red-500/50 bg-red-500/5' },
                  { type: 'design', label: 'Design Revision', emoji: '🎨', color: 'border-purple-500/20 hover:border-purple-500/50 bg-purple-500/5' },
                  { type: 'dev_issue', label: 'Development Issue', emoji: '💻', color: 'border-blue-500/20 hover:border-blue-500/50 bg-blue-500/5' },
                  { type: 'feature_req', label: 'Feature Request', emoji: '⚡', color: 'border-amber-500/20 hover:border-amber-500/50 bg-amber-500/5' },
                  { type: 'change_req', label: 'Change Request', emoji: '🔄', color: 'border-emerald-500/20 hover:border-emerald-500/50 bg-emerald-500/5' },
                  { type: 'billing', label: 'Billing Support', emoji: '💰', color: 'border-primary/20 hover:border-primary/40 bg-primary/5' },
                  { type: 'document', label: 'Document Support', emoji: '📄', color: 'border-sky-500/20 hover:border-sky-500/50 bg-sky-500/5' },
                  { type: 'meeting', label: 'Meeting Request', emoji: '📅', color: 'border-indigo-500/20 hover:border-indigo-500/50 bg-indigo-500/5' },
                  { type: 'general', label: 'General Question', emoji: '❓', color: 'border-slate-500/20 hover:border-slate-500/50 bg-slate-500/5' },
                ].map(card => (
                  <Card
                    key={card.type}
                    onClick={() => {
                      setNewTicketType(card.type)
                      if (projects.length > 0) setNewTicketProjectId(projects[0].id)
                      setIsSubmitModalOpen(true)
                    }}
                    className={cn(
                      'border p-4 flex flex-col justify-between items-start gap-4 cursor-pointer hover:-translate-y-0.5 transition-all duration-200 select-none group',
                      card.color
                    )}
                  >
                    <div className="text-2xl">{card.emoji}</div>
                    <div className="w-full">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-xs text-foreground group-hover:text-primary dark:group-hover:text-orchid transition-colors">{card.label}</span>
                        <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/60 group-hover:translate-x-0.5 transition-transform" />
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            </div>

            <div className="space-y-4">
              <div className="flex overflow-x-auto no-scrollbar border-b border-border/60">
                {[
                  { key: 'open', label: 'Open Requests' },
                  { key: 'waiting_for_team', label: 'Waiting for Netgain' },
                  { key: 'waiting_for_client', label: 'Waiting for You' },
                  { key: 'resolved', label: 'Resolved & Closed' },
                ].map(tab => (
                  <Button
                    key={tab.key}
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setActiveTicketTab(tab.key)}
                    className={cn(
                      'h-auto px-3 sm:px-4 py-2.5 text-xs font-semibold rounded-none border-b-2 transition-all -mb-px whitespace-nowrap shrink-0',
                      activeTicketTab === tab.key
                        ? 'border-gold text-primary font-bold hover:bg-transparent'
                        : 'border-transparent text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {tab.label}
                  </Button>
                ))}
              </div>

              <div className="space-y-3">
                {(() => {
                  const filtered = tickets.filter(ticket => {
                    const status = (ticket.status || 'open').toLowerCase()
                    if (activeTicketTab === 'open') return ['open', 'assigned', 'in_progress', 'testing'].includes(status)
                    if (activeTicketTab === 'waiting_for_team') return status === 'waiting_for_team'
                    if (activeTicketTab === 'waiting_for_client') return status === 'waiting_for_client'
                    if (activeTicketTab === 'resolved') return ['resolved', 'closed'].includes(status)
                    return true
                  })

                  if (filtered.length === 0) {
                    return (
                      <div className="text-center py-12 border border-dashed border-border/80 bg-card rounded-2xl">
                        <Inbox className="h-8 w-8 mx-auto text-muted-foreground/60 mb-2" />
                        <p className="text-sm font-semibold text-muted-foreground">No requests found</p>
                        <p className="text-xs text-muted-foreground mt-1">If you need help, click one of the quick categories above to open a ticket.</p>
                      </div>
                    )
                  }

                  return filtered.map(ticket => {
                    const project = projects.find(p => p.id === ticket.project_id)
                    const managerName = ticket.assigned_name || 'Unassigned'
                    const lastUpdated = formatDate(ticket.updated_at || ticket.created_at)

                    return (
                      <Card
                        key={ticket.id}
                        className={cn(
                          'bg-card border-border/50 hover:border-border/80 transition-all p-5 relative overflow-hidden select-none hover:shadow-md group',
                          !ticket.is_read && 'border-gold/30 shadow-[0_0_15px_rgba(212,175,55,0.05)]'
                        )}
                      >
                        <Button type="button" variant="ghost" aria-label={`Open support request: ${ticket.title}`} onClick={() => setSelectedTicket(ticket)} className="absolute inset-0 z-10 h-full w-full rounded-xl p-0 opacity-0 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring">
                          <span className="sr-only">Open support request: {ticket.title}</span>
                        </Button>
                        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                          <div className="space-y-1.5 flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-primary px-1.5 py-0.5 rounded bg-primary/10 border border-gold/10">
                                {ticket.request_type || 'general'}
                              </span>
                              <h3 className="font-semibold text-sm text-foreground truncate min-w-0">{ticket.title}</h3>
                              {!ticket.is_read && (
                                <span className="text-[9px] px-1.5 py-0.5 rounded bg-gold/20 text-gold font-bold animate-pulse">NEW</span>
                              )}
                            </div>
                            <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap">
                              <span>Project: <strong className="text-foreground/90 font-medium">{project ? project.title : 'General Support'}</strong></span>
                              <span>•</span>
                              <span>Assigned Manager: <strong className="text-foreground/90 font-medium">{managerName}</strong></span>
                              <span>•</span>
                              <span>Updated {lastUpdated}</span>
                            </div>
                            {ticket.reply && (
                              <p className="text-xs text-muted-foreground/80 line-clamp-1 italic mt-1 bg-muted/5 p-2 rounded border border-border/20">
                                Last response: "{ticket.reply}"
                              </p>
                            )}
                          </div>

                          <div className="flex sm:flex-col items-center sm:items-end gap-2 shrink-0 w-full sm:w-auto justify-between border-t sm:border-t-0 pt-3 sm:pt-0 border-border/30">
                            <Badge className={cn('capitalize text-[10px] px-2.5 py-1 border', {
                              'text-blue-400 bg-blue-500/10 border-blue-500/20': ticket.status === 'open' || ticket.status === 'assigned',
                              'text-amber-400 bg-amber-500/10 border-amber-500/20': ticket.status === 'in_progress' || ticket.status === 'waiting_for_team',
                              'text-purple-400 bg-purple-500/10 border-purple-500/20': ticket.status === 'testing' || ticket.status === 'waiting_for_client',
                              'text-emerald-400 bg-emerald-500/10 border-emerald-500/20': ticket.status === 'resolved',
                              'text-muted-foreground bg-slate-500/10 border-slate-500/20': ticket.status === 'closed',
                            })}>
                              {ticket.status === 'waiting_for_team' ? 'Waiting for Netgain' : ticket.status === 'waiting_for_client' ? 'Waiting for You' : ticket.status || 'open'}
                            </Badge>
                            <Badge variant="outline" className={cn('text-[9px] border px-2 py-0.5', {
                              'text-slate-400 border-slate-500/20 bg-slate-500/5': ticket.priority === 'low',
                              'text-blue-400 border-blue-500/20 bg-blue-500/5': ticket.priority === 'medium',
                              'text-amber-400 border-amber-500/20 bg-amber-500/5': ticket.priority === 'high',
                              'text-red-400 border-red-500/20 bg-red-500/5': ticket.priority === 'urgent' || ticket.priority === 'critical',
                            })}>
                              {ticket.priority || 'medium'}
                            </Badge>
                          </div>
                        </div>
                      </Card>
                    )
                  })
                })()}
              </div>
            </div>
          </div>
        )
      )}

      {/* Guided Request Submission Modal */}
      <Dialog open={isSubmitModalOpen} onOpenChange={setIsSubmitModalOpen}>
        <DialogContent className="w-[calc(100%-2rem)] sm:max-w-lg max-h-[90dvh] overflow-y-auto bg-card border-border/80 text-foreground text-xs p-0">
          <DialogHeader className="p-4 sm:p-6 border-b border-border/40 bg-muted/10">
            <DialogTitle className="text-base font-bold text-primary uppercase tracking-wider flex items-center gap-2">
              Create Support Request
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Raise a guided support request. Pre-selected category: <strong className="text-primary capitalize">{newTicketType}</strong>
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleClientSubmitTicket} className="p-4 sm:p-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <Label>Request Category</Label>
                <Select value={newTicketType} onValueChange={setNewTicketType}>
                  <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="bug">🐞 Report Bug</SelectItem>
                    <SelectItem value="design">🎨 Design Revision</SelectItem>
                    <SelectItem value="dev_issue">💻 Development Issue</SelectItem>
                    <SelectItem value="feature_req">⚡ Feature Request</SelectItem>
                    <SelectItem value="change_req">🔄 Change Request</SelectItem>
                    <SelectItem value="billing">💰 Billing Support</SelectItem>
                    <SelectItem value="document">📄 Document Support</SelectItem>
                    <SelectItem value="meeting">📅 Meeting Request</SelectItem>
                    <SelectItem value="general">❓ General Question</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label>Priority Level</Label>
                <Select value={newTicketPriority} onValueChange={setNewTicketPriority}>
                  <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="low">Low Priority</SelectItem>
                    <SelectItem value="medium">Medium Priority</SelectItem>
                    <SelectItem value="high">High Priority</SelectItem>
                    <SelectItem value="urgent">Urgent Priority</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1">
              <Label>Related Project Workspace</Label>
              <Select value={newTicketProjectId} onValueChange={setNewTicketProjectId}>
                <SelectTrigger className="h-9 text-xs"><SelectValue placeholder="Select project" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">General / No Specific Project</SelectItem>
                  {projects.map(p => <SelectItem key={p.id} value={p.id}>{p.title}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label htmlFor="t-subj">Subject</Label>
              <Input
                id="t-subj"
                placeholder="Summarize your request in one sentence..."
                value={newTicketSubject}
                onChange={e => setNewTicketSubject(e.target.value)}
                className="h-9 bg-muted/10 border-border focus-visible:ring-gold"
                required
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="t-desc">Detailed Description</Label>
              <Textarea
                id="t-desc"
                placeholder="Provide logs, screenshots, references, or instructions so our team can resolve it..."
                value={newTicketDescription}
                onChange={e => setNewTicketDescription(e.target.value)}
                className="bg-muted/10 border-border focus-visible:ring-gold min-h-[120px] resize-y"
                required
              />
            </div>

            <div className="space-y-1">
              <Label>Attachments</Label>
              <div className="border border-dashed border-border p-4 rounded-xl bg-muted/5 hover:bg-muted/10 transition-colors relative flex flex-col items-center justify-center text-center cursor-pointer">
                <Input
                  type="file"
                  multiple
                  onChange={e => { if (e.target.files) setNewTicketFiles(Array.from(e.target.files)) }}
                  className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                />
                <Cloud className="h-6 w-6 text-muted-foreground mb-1.5" />
                <p className="font-semibold text-muted-foreground">Select files to upload</p>
                <p className="text-[10px] text-muted-foreground/60 mt-0.5">Upload screenshots, logs, or references (max 20MB)</p>
              </div>
              {newTicketFiles.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {newTicketFiles.map((f, i) => (
                    <Badge key={i} variant="outline" className="text-[10px] pl-2 pr-1 py-0.5 flex items-center gap-1.5">
                      <span className="truncate max-w-[120px]">{f.name}</span>
                      <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${f.name}`} onClick={() => setNewTicketFiles(prev => prev.filter((_, idx) => idx !== i))} className="h-4 w-4 p-0 hover:bg-transparent hover:text-destructive font-bold">×</Button>
                    </Badge>
                  ))}
                </div>
              )}
            </div>

            <DialogFooter className="pt-4 border-t border-border/40 gap-2">
              <Button type="button" variant="outline" onClick={() => setIsSubmitModalOpen(false)} className="h-9 text-xs">
                Cancel
              </Button>
              <Button type="submit" variant="gold" disabled={submittingAction} className="h-9 text-xs font-bold">
                {submittingAction ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Submit Request'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Conversational Ticket Thread Modal */}
      <Dialog open={!!selectedTicket} onOpenChange={(open) => { if (!open) setSelectedTicket(null) }}>
        <DialogContent className="w-[calc(100%-1.5rem)] sm:max-w-2xl bg-card border-border/80 text-foreground text-xs p-0 overflow-hidden flex flex-col h-[88dvh]">
          <DialogHeader className="p-4 sm:p-5 border-b border-border/40 bg-muted/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0 pr-10">
            <div className="space-y-1.5 flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <Badge className="bg-primary/10 text-primary border border-gold/10 text-[9px] uppercase tracking-wider font-bold">
                  {selectedTicket?.request_type || 'general'}
                </Badge>
                <DialogTitle className="text-sm font-bold text-foreground truncate min-w-0">
                  {selectedTicket?.title}
                </DialogTitle>
              </div>
              <p className="text-xs text-muted-foreground flex items-center gap-2 sm:gap-3 flex-wrap">
                <span>Manager: <strong className="text-foreground/80">{selectedTicket?.assigned_name || 'Unassigned'}</strong></span>
                <span>•</span>
                <span>Project: <strong className="text-foreground/80">{projects.find(p => p.id === selectedTicket?.project_id)?.title || 'General'}</strong></span>
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0 self-start pt-1">
              <Badge className={cn('capitalize text-[9px] border', {
                'text-blue-400 bg-blue-500/10 border-blue-500/20': selectedTicket?.status === 'open' || selectedTicket?.status === 'assigned',
                'text-amber-400 bg-amber-500/10 border-amber-500/20': selectedTicket?.status === 'in_progress' || selectedTicket?.status === 'waiting_for_team',
                'text-purple-400 bg-purple-500/10 border-purple-500/20': selectedTicket?.status === 'testing' || selectedTicket?.status === 'waiting_for_client',
                'text-emerald-400 bg-emerald-500/10 border-emerald-500/20': selectedTicket?.status === 'resolved',
                'text-muted-foreground bg-slate-500/10 border-slate-500/20': selectedTicket?.status === 'closed',
              })}>
                {selectedTicket?.status === 'waiting_for_team' ? 'Waiting for Netgain' : selectedTicket?.status === 'waiting_for_client' ? 'Waiting for You' : selectedTicket?.status}
              </Badge>
              {selectedTicket?.status !== 'closed' && selectedTicket?.status !== 'resolved' && (
                <Button size="sm" variant="outline" onClick={handleClientCloseTicket} className="h-7 text-[10px] border-red-500/20 text-red-400 hover:bg-red-500/10">
                  Close Request
                </Button>
              )}
            </div>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto p-5 space-y-4 bg-muted/5 min-h-0">
            <div className="flex items-start gap-3">
              <Avatar className="h-8 w-8 border border-border shrink-0">
                <AvatarFallback className="bg-primary/20 text-primary font-bold text-xs">CL</AvatarFallback>
              </Avatar>
              <div className="space-y-1 max-w-[80%]">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-foreground">{session?.name || 'You'}</span>
                  <span className="text-[10px] text-muted-foreground/60">{selectedTicket && formatDate(selectedTicket.created_at)}</span>
                </div>
                <div className="p-3 bg-primary/10 border border-gold/10 text-foreground text-xs rounded-xl rounded-tl-none whitespace-pre-wrap leading-relaxed">
                  {selectedTicket?.message}
                </div>
                {selectedTicket?.attachments && selectedTicket.attachments.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {selectedTicket.attachments.map((att: any, idx: number) => (
                      <a key={idx} href={att.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 px-2.5 py-1.5 border border-border/80 bg-card rounded-lg hover:border-gold/30 hover:bg-muted/10 transition-colors text-[10px]">
                        <FileText className="h-3.5 w-3.5 text-primary" />
                        <span className="truncate max-w-[120px] font-medium text-foreground">{att.name}</span>
                        <Download className="h-3 w-3 text-muted-foreground" />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {loadingMessages ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="h-6 w-6 animate-spin text-primary" />
              </div>
            ) : (
              chatMessages.map(msg => {
                const isMe = msg.sender_role === 'client'
                return (
                  <div key={msg.id} className={cn('flex items-start gap-3', isMe ? 'justify-end' : '')}>
                    {!isMe && (
                      <Avatar className="h-8 w-8 border border-border shrink-0">
                        <AvatarFallback className="bg-orchid-soft text-primary dark:text-orchid font-bold text-xs">NG</AvatarFallback>
                      </Avatar>
                    )}
                    <div className={cn('space-y-1 max-w-[80%]', isMe ? 'text-right' : '')}>
                      <div className="flex items-center gap-2 flex-row-reverse justify-end">
                        <span className="font-semibold text-foreground">{isMe ? 'You' : msg.sender_name}</span>
                        <span className="text-[10px] text-muted-foreground/60">{formatDate(msg.created_at)}</span>
                      </div>
                      <div className={cn(
                        'p-3 text-left text-xs rounded-xl whitespace-pre-wrap leading-relaxed',
                        isMe ? 'bg-primary/15 border border-primary/25 text-foreground rounded-tr-none' : 'bg-muted/30 border border-border text-foreground rounded-tl-none'
                      )}>
                        {msg.message}
                      </div>
                      {msg.attachments && msg.attachments.length > 0 && (
                        <div className={cn('flex flex-wrap gap-1.5 mt-2', isMe ? 'justify-end' : '')}>
                          {msg.attachments.map((att: any, idx: number) => (
                            <a key={idx} href={att.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 px-2.5 py-1.5 border border-border/80 bg-card rounded-lg hover:border-primary/30 hover:bg-muted/20 transition-colors text-[10px]">
                              <FileText className="h-3.5 w-3.5 text-primary dark:text-orchid" />
                              <span className="truncate max-w-[120px] font-medium text-foreground">{att.name}</span>
                              <Download className="h-3 w-3 text-muted-foreground" />
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                    {isMe && (
                      <Avatar className="h-8 w-8 border border-border shrink-0">
                        <AvatarFallback className="bg-primary/20 text-primary dark:text-orchid font-bold text-xs">CL</AvatarFallback>
                      </Avatar>
                    )}
                  </div>
                )
              })
            )}

            {selectedTicket?.timeline && selectedTicket.timeline.length > 0 && (
              <div className="pt-4 border-t border-border/30 space-y-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <History className="h-3.5 w-3.5" /> Ticket Timeline Log
                </p>
                <div className="space-y-1.5 pl-2 border-l border-border/50">
                  {selectedTicket.timeline.map((evt: any, idx: number) => (
                    <div key={idx} className="text-[11px] text-muted-foreground flex justify-between gap-4">
                      <span>• <strong className="text-foreground/80 font-medium">{evt.event}</strong> ({evt.notes || '—'})</span>
                      <span className="font-sans tabular-nums-lining text-[10px] text-muted-foreground/70 shrink-0">{new Date(evt.date).toLocaleString('en-IN', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' })}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {selectedTicket?.status !== 'closed' && selectedTicket?.status !== 'resolved' ? (
            <form onSubmit={handleClientSendReply} className="p-4 border-t border-border/40 bg-card shrink-0 space-y-3">
              <div className="flex gap-2">
                <Textarea
                  placeholder="Type your response here..."
                  value={chatInput}
                  onChange={e => setChatInput(e.target.value)}
                  className="flex-1 min-h-[44px] max-h-[120px] bg-muted/10 border-border text-foreground text-xs"
                />
                <Button type="submit" variant="default" disabled={sendingMessage || (!chatInput.trim() && chatFiles.length === 0)} className="h-11 px-4 font-semibold text-xs gap-1.5 shrink-0">
                  {sendingMessage ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                  Reply
                </Button>
              </div>
              <div className="flex items-center gap-3">
                <div className="relative">
                  <Button type="button" variant="outline" size="sm" className="h-7 text-[10px] gap-1 px-2.5">
                    <Cloud className="h-3.5 w-3.5" /> Attach Files
                  </Button>
                  <Input
                    type="file"
                    multiple
                    onChange={e => { if (e.target.files) setChatFiles(prev => [...prev, ...Array.from(e.target.files!)]) }}
                    className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                  />
                </div>
                {chatFiles.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {chatFiles.map((f, i) => (
                      <Badge key={i} variant="outline" className="text-[9px] pl-2 pr-1 py-0 flex items-center gap-1">
                        <span className="truncate max-w-[80px]">{f.name}</span>
                        <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${f.name}`} onClick={() => setChatFiles(prev => prev.filter((_, idx) => idx !== i))} className="h-3.5 w-3.5 p-0 hover:bg-transparent hover:text-destructive font-bold">×</Button>
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            </form>
          ) : (
            <div className="p-4 border-t border-border/40 bg-muted/5 text-center text-xs text-muted-foreground shrink-0 font-medium">
              This support request has been {selectedTicket?.status} and is closed for further replies.
            </div>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog />
    </>
  )
}
