'use client'

import { FormActions } from '@/components/ui/form-actions'
import { useRef, useState } from 'react'
import { Loader2, Plus } from '@/components/ui/icons'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { ConfirmAction } from '@/components/support/confirm-action'
import { useToast } from '@/hooks/use-toast'
import { Conversation } from '@/components/support/conversation'
import { FilePicker, useSupportUploads } from '@/components/support/files'
import { Choice, SupportInbox } from '@/components/support/inbox'
import { priorities, sendSupport, topics, type Ticket } from '@/lib/support'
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
  onRefreshNotifications: (patch?: Pick<Ticket, 'id' | 'status' | 'reply'>) => void
}

function NewRequest({ projects, dismiss, created }: {
  projects: ClientProject[]; dismiss: () => void; created: () => void
}) {
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [project, setProject] = useState('')
  const [topic, setTopic] = useState('general')
  const [priority, setPriority] = useState('medium')
  const [files, setFiles] = useState<File[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const lock = useRef(false)
  const attempt = useRef<{ fingerprint: string; id: string } | null>(null)
  const upload = useSupportUploads()
  const [discard, setDiscard] = useState(false)
  const { toast } = useToast()

  function cancel() {
    if (lock.current) return
    if (subject.trim() || message.trim() || files.length) return setDiscard(true)
    dismiss()
  }

  async function submit() {
    if (lock.current || !subject.trim() || !message.trim()) return
    lock.current = true
    setBusy(true)
    setError('')
    try {
      const attachments = await upload(files, project)
      const request = {
        action: 'create', title: subject.trim(), message: message.trim(), priority,
        projectId: project || null, requestType: topic, attachments,
      }
      const fingerprint = JSON.stringify(request)
      if (attempt.current?.fingerprint !== fingerprint) attempt.current = { fingerprint, id: crypto.randomUUID() }
      await sendSupport('/api/client/support', { ...request, requestId: attempt.current.id })
      toast({ title: 'Request sent', description: 'You can follow the conversation in Support.' })
      created()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send your request. Try again.')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  return (
    <>
      <Dialog open onOpenChange={open => { if (!open) void cancel() }}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto bg-card p-5 sm:p-6">
          <div className="space-y-1.5">
            <DialogTitle>New request</DialogTitle>
            <DialogDescription>Tell the Netgain team what you need help with.</DialogDescription>
          </div>
          <form className="min-w-0 space-y-4" onSubmit={e => { e.preventDefault(); void submit() }}>
            <fieldset disabled={busy} className="min-w-0 space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="request-subject">Subject</Label>
                <Input id="request-subject" required maxLength={200} placeholder="What do you need help with?"
                  value={subject} onChange={e => setSubject(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="request-details">Details</Label>
                <Textarea id="request-details" required maxLength={20000} rows={4} placeholder="Describe the issue or change you need."
                  value={message} onChange={e => setMessage(e.target.value)} />
              </div>
              {!!projects.length && <Choice label="Project (optional)" value={project} disabled={!!files.length} onChange={setProject}>
                <option value="">No specific project</option>
                {projects.map(p => <option value={p.id} key={p.id}>{p.title}</option>)}
              </Choice>}
              {!!projects.length && (project ? (
                <div className="space-y-1.5">
                  <FilePicker files={files} setFiles={setFiles} disabled={busy} />
                  <p className="text-xs text-muted-foreground">{files.length ? 'Remove the files to change projects.' : 'Up to 10 files, 20 MB each. Files are saved to the project.'}</p>
                </div>
              ) : <p className="text-xs text-muted-foreground">Select a project to attach files.</p>)}
              <details className="portal-disclosure">
                <summary className="cursor-pointer font-medium">Topic and priority (optional)</summary>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <Choice label="Topic" value={topic} onChange={setTopic}>
                    {Object.entries(topics).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
                  </Choice>
                  <Choice label="Priority" value={priority} onChange={setPriority}>
                    {Object.entries(priorities).filter(([key]) => key !== 'critical').map(([key, name]) => <option key={key} value={key}>{name}</option>)}
                  </Choice>
                </div>
              </details>
            </fieldset>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <FormActions className="border-t pt-4">
              <Button type="button" variant="outline" disabled={busy} onClick={() => void cancel()}>Cancel</Button>
              <Button type="submit" disabled={busy || !subject.trim() || !message.trim()}>
                {busy && <Loader2 className="animate-spin" />}Send request
              </Button>
            </FormActions>
          </form>
        </DialogContent>
      </Dialog>
      {discard && <ConfirmAction action="discard" cancel={() => setDiscard(false)} confirm={dismiss} />}
    </>
  )
}

export function SupportSection({ visible, session, projects, tickets, notificationsState, selectedTicket,
  setSelectedTicket, isSubmitModalOpen, setIsSubmitModalOpen, onRefreshNotifications }: SupportSectionProps) {
  const [listKey, setListKey] = useState(0)
  if (!visible || !session) return null
  const ticket = tickets.find(t => t.id === selectedTicket?.id) || (notificationsState.error ? selectedTicket : null)
  return (
    <div className="min-w-0 space-y-5">
      <div className="flex items-start justify-between gap-3 sm:items-center">
        <div>
          <h1 className="workspace-title">Support</h1>
          <p className="mt-1 text-sm text-muted-foreground">Ask for help or follow up on a request.</p>
        </div>
        <Button onClick={() => setIsSubmitModalOpen(true)}><Plus />New request</Button>
      </div>
      {notificationsState.error && <SectionErrorBanner message="Could not refresh your requests." onRetry={notificationsState.onRetry} />}
      {notificationsState.loading && !tickets.length ? <SectionLoadingState label="Loading requests…" /> :
        (!notificationsState.error || !!tickets.length) && <SupportInbox key={listKey} tickets={tickets} projects={projects}
          onOpen={row => setSelectedTicket(tickets.find(t => t.id === row.id) || null)} />}
      {isSubmitModalOpen && <NewRequest projects={projects} dismiss={() => setIsSubmitModalOpen(false)}
        created={() => {
          setIsSubmitModalOpen(false)
          setListKey(key => key + 1)
          onRefreshNotifications()
        }} />}
      {ticket && !isSubmitModalOpen && <Conversation key={ticket.id} ticket={ticket} account={session.clientId || session.email || ''}
        project={projects.find(p => p.id === ticket.project_id)?.title}
        onDismiss={() => setSelectedTicket(null)} onRefresh={onRefreshNotifications}
        load={async () => {
          const response = await fetch('/api/client/notifications?ticketId=' + encodeURIComponent(ticket.id), { cache: 'no-store' })
          const json = await response.json()
          if (!response.ok || !Array.isArray(json.data)) throw new Error('Unable to load replies')
          return json.data
        }}
        onReply={async reply => {
          const result = await sendSupport('/api/client/support', { ...reply, action: 'reply' })
          onRefreshNotifications({ id: ticket.id, status: result.status, reply: reply.message })
        }}
        onCloseRequest={async () => {
          await sendSupport('/api/client/support', { action: 'close', ticketId: ticket.id })
          onRefreshNotifications({ id: ticket.id, status: 'closed' })
        }} />}
    </div>
  )
}
