'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import useSWR from 'swr'
import { Loader2, Send } from '@/components/ui/icons'
import { Button } from '@/components/ui/button'
import { ConfirmAction } from './confirm-action'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/hooks/use-toast'
import { cn, formatDateTime } from '@/lib/utils'
import { finished, priorities, statusOf, topicLabel, type Attachment, type SupportMessage, type Ticket } from '@/lib/support'
import { FileLinks, FilePicker, useSupportUploads } from './files'
import { Status } from './inbox'

type Reply = { ticketId: string; message: string; requestId: string; attachments: Attachment[]; requestClientReply: boolean }
type Props = {
  ticket: Ticket
  account: string
  project?: string
  client?: string
  onDismiss: () => void
  load: () => Promise<SupportMessage[]>
  subscribe?: (refresh: () => void) => () => void
  onReply?: (reply: Reply) => Promise<void>
  onCloseRequest?: () => Promise<void>
  onRefresh: () => void
  management?: ReactNode
  saving?: boolean
  dirty?: boolean
}

function Message({ name, message, date, files, own }: {
  name: string; message: string; date: string; files?: Attachment[]; own: boolean
}) {
  return (
    <article className={cn('w-fit max-w-[94%] space-y-2 rounded-xl border px-3.5 py-3 sm:max-w-[85%]',
      own ? 'ml-auto rounded-br-sm border-transparent bg-muted' : 'rounded-bl-sm bg-card')}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs">
        <span className="font-semibold [overflow-wrap:anywhere]">{name}</span>
        <time dateTime={date} className="text-muted-foreground">{formatDateTime(date)}</time>
      </div>
      {message && <p className="whitespace-pre-wrap text-sm leading-relaxed [overflow-wrap:anywhere]">{message}</p>}
      <FileLinks files={files} />
    </article>
  )
}

// Mount with a ticket key so text, selected files and retry identifiers stay in the same conversation.
export function Conversation({ ticket, account, project, client, load, subscribe, onDismiss, onReply,
  onCloseRequest, onRefresh, management, saving, dirty }: Props) {
  const admin = !!management
  const [managing, setManaging] = useState(false)
  const [text, setText] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [wait, setWait] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const lock = useRef(false)
  const attempt = useRef<{ fingerprint: string; id: string } | null>(null)
  const upload = useSupportUploads()
  const [confirmation, setConfirmation] = useState<'close' | 'discard' | null>(null)
  const { toast } = useToast()
  const { data: messages, error: loadError, mutate } = useSWR(
    ['support-thread', admin, account, ticket.id], load,
    { refreshInterval: admin ? 30000 : 15000, revalidateOnFocus: true, dedupingInterval: 2000 }
  )
  useEffect(() => subscribe?.(() => { void mutate() }), [subscribe, mutate])
  const scroll = useRef<HTMLDivElement>(null)
  const follow = useRef(true)
  useEffect(() => {
    const element = scroll.current
    if (element && follow.current && messages?.length) element.scrollTop = element.scrollHeight
  }, [messages?.length, managing])

  function dismiss() {
    if (lock.current || saving) return
    if (dirty || files.length || text.trim()) return setConfirmation('discard')
    onDismiss()
  }

  async function act(close: boolean) {
    const message = text.trim()
    if (lock.current || saving || (!close && (!onReply || (!message && !files.length)))) return
    lock.current = true
    setBusy(true)
    setError('')
    try {
      if (close) {
        await onCloseRequest!()
        toast({ title: 'Request closed' })
        onDismiss()
      } else {
        const attachments = await upload(files, ticket.project_id)
        const fingerprint = JSON.stringify([message, attachments, wait])
        if (attempt.current?.fingerprint !== fingerprint) attempt.current = { fingerprint, id: crypto.randomUUID() }
        await onReply!({ ticketId: ticket.id, message, attachments, requestId: attempt.current.id, requestClientReply: wait })
        attempt.current = null
        setText('')
        setFiles([])
        setWait(false)
        follow.current = true
        void mutate()
        toast({ title: 'Reply sent' })
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save. Please try again.')
      onRefresh()
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  const done = finished(ticket)
  const canReply = onReply && statusOf(ticket) !== 'closed'
  return (
    <>
      <Dialog open onOpenChange={open => { if (!open) void dismiss() }}>
        <DialogContent className="flex h-[min(90dvh,760px)] max-w-2xl flex-col gap-0 overflow-hidden bg-card p-0 max-sm:h-[100dvh] max-sm:w-full max-sm:rounded-none">
          <div className="shrink-0 space-y-2 border-b px-4 py-4 sm:px-6">
            <DialogTitle className="line-clamp-2 pr-7 leading-snug [overflow-wrap:anywhere]">{ticket.title}</DialogTitle>
            <DialogDescription className="line-clamp-2 text-xs [overflow-wrap:anywhere]">
              {[client, project, topicLabel(ticket), priorities[ticket.priority || 'medium'] + ' priority',
                !admin && ticket.assigned_name !== 'Unassigned' && ticket.assigned_name].filter(Boolean).join(' · ')}
            </DialogDescription>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Status ticket={ticket} admin={admin} />
              {management && <Button size="sm" variant="outline" disabled={busy || saving}
                onClick={() => setManaging(!managing)}>{managing ? 'Back to conversation' : 'Manage request'}</Button>}
              {onCloseRequest && !done && <Button size="sm" variant="ghost" disabled={busy || !!text.trim() || !!files.length}
                onClick={() => setConfirmation('close')}>Close request</Button>}
            </div>
          </div>
          {management && <div hidden={!managing} className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
            {management}
            <details className="portal-disclosure mt-5">
              <summary className="cursor-pointer font-medium">All attachments</summary>
              <div className="mt-3 space-y-2">
                <FileLinks files={ticket.attachments} />
                {messages?.map(m => <FileLinks key={m.id} files={m.attachments} />)}
                {loadError ? <p>Could not load all files. Retry in the conversation.</p> :
                  !messages ? <p>Loading files…</p> : !ticket.attachments?.length && !messages.some(m => m.attachments?.length) && <p>No files attached.</p>}
              </div>
            </details>
          </div>}
          {!managing && <>
            <div ref={scroll} onScroll={e => {
              const el = e.currentTarget
              follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 70
            }} className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-6" role="log" aria-label="Conversation">
              <Message own={!admin} name={client || 'You'} message={ticket.message} date={ticket.created_at} files={ticket.attachments} />
              {messages?.map(m => {
                const team = m.sender_role === 'team'
                return <Message key={m.id} own={team === admin} message={m.message} files={m.attachments} date={m.created_at}
                  name={admin ? m.sender_name || (team ? 'Netgain' : client!) : team ? 'Netgain team' : 'You'} />
              })}
              {messages?.length === 0 && ticket.reply && <Message name="Last response" message={ticket.reply}
                date={ticket.updated_at || ticket.created_at} own={false} />}
              {loadError ? <div role="alert" className="flex flex-wrap items-center justify-between gap-2 text-sm">
                Could not load the latest replies.<Button variant="outline" size="sm" onClick={() => void mutate()}>Retry</Button>
              </div> : !messages && <p role="status" className="text-sm text-muted-foreground">Loading replies…</p>}
            </div>
            {canReply ? (
              <form className="max-h-[46%] shrink-0 space-y-2 overflow-y-auto border-t p-4 sm:px-6"
                onSubmit={e => { e.preventDefault(); void act(false) }}>
                {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
                <Textarea aria-label="Reply" placeholder={statusOf(ticket) === 'resolved' ? 'Reply to reopen this request…' : 'Write a reply…'}
                  maxLength={20000} className="min-h-16 resize-none" rows={2} value={text} disabled={busy}
                  onChange={e => setText(e.target.value)} />
                <div className="flex flex-wrap items-start justify-between gap-2">
                  {admin ? <label className="flex items-center gap-2 py-2 text-xs">
                    <input type="checkbox" checked={wait} disabled={busy} onChange={e => setWait(e.target.checked)} />Ask for a client reply
                  </label> : ticket.project_id && <FilePicker files={files} setFiles={setFiles} disabled={busy} />}
                  <Button type="submit" className="ml-auto" disabled={busy || saving || (!text.trim() && !files.length)}>
                    {busy ? <Loader2 className="animate-spin" /> : <Send />}Send reply
                  </Button>
                </div>
              </form>
            ) : <p className="border-t p-4 text-center text-sm text-muted-foreground">
              {statusOf(ticket) === 'closed' ? 'This request is closed.' : 'You have read-only access.'}
            </p>}
          </>}
        </DialogContent>
      </Dialog>
      {confirmation && <ConfirmAction action={confirmation} cancel={() => setConfirmation(null)} confirm={() => {
        setConfirmation(null)
        if (confirmation === 'close') void act(true)
        else onDismiss()
      }} />}
    </>
  )
}
