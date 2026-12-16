'use client'

import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import useSWR from 'swr'
import { Calendar, RefreshCw } from '@/components/ui/icons'
import { Conversation } from '@/components/support/conversation'
import { Choice, SupportInbox } from '@/components/support/inbox'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { PageHeader } from '@/components/ui/page-header'
import { SectionErrorBanner, SectionLoadingState } from '@/components/client-portal/section-feedback'
import { useUser } from '@/components/user-provider'
import { usePermissions } from '@/hooks/use-permissions'
import { useToast } from '@/hooks/use-toast'
import { supabase, isSupabaseConfigured } from '@/lib/supabase'
import { formatDateTime } from '@/lib/utils'
import {
  assignmentStatus, clientFor, clientLabel, priorities, sendSupport, statuses, statusOf,
  type Directory, type Project, type Ticket,
} from '@/lib/support'

async function staffAction(path: string, body: object) {
  const { data } = await supabase.auth.getSession()
  if (!data.session) throw new Error('Please sign in again.')
  return sendSupport('/api/support/' + path, body, data.session.access_token)
}

type Resources = Directory & { projects: Project[] }
const empty: Resources = { clients: [], staff: [], projects: [], bookingUrl: '' }

async function loadResources(): Promise<Resources> {
  const [staff, projects, clients, settings] = await Promise.all([
    supabase.from('profiles').select('id,full_name,email').order('full_name'),
    supabase.from('projects').select('id,title,client_id').order('title'),
    supabase.from('crm_clients').select('id,name,business,email'),
    supabase.from('company_settings').select('company').limit(1).maybeSingle(),
  ])
  const booking = settings.data?.company?.calBookingUrl || process.env.NEXT_PUBLIC_CAL_BOOKING_URL
  return {
    staff: staff.data || [], projects: projects.data || [], clients: clients.data || [],
    bookingUrl: typeof booking === 'string' && /^https:\/\//i.test(booking.trim()) ? booking.trim() : '',
  }
}

async function loadTickets(): Promise<Ticket[]> {
  if (!isSupabaseConfigured()) throw new Error('Support is unavailable')
  const { data, error } = await supabase.from('client_notifications').select('*')
    .eq('type', 'support').neq('client_id', 'admin').order('updated_at', { ascending: false })
  if (error) throw error
  return data || []
}

function AdminRequest({ ticket, resources, dismiss, refresh, apply }: {
  ticket: Ticket; resources: Resources; dismiss: () => void; refresh: () => void; apply: (saved: Ticket) => void
}) {
  const { user } = useUser()
  const { hasPermission } = usePermissions()
  const writable = hasPermission('support', 'update')
  const { toast } = useToast()
  const lock = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [draft, setDraft] = useState<{ original: string; text: string } | null>(null)
  const notes = ticket.internal_notes || ''
  const changed = !!draft && draft.text !== notes
  const conflict = changed && draft.original !== notes
  const [kind, setKind] = useState('task')
  const [title, setTitle] = useState(ticket.title)
  const [category, setCategory] = useState('Functional')
  const owner = clientFor(ticket, resources)
  const projects = resources.projects.filter(p => owner ? p.client_id === owner.id :
    p.client_id === ticket.client_id || p.id === ticket.project_id)
  const [projectId, setProjectId] = useState(ticket.project_id || '')
  const project = resources.projects.find(p => p.id === ticket.project_id)
  const closed = statusOf(ticket) === 'closed'
  const { staff } = resources
  const assignee = staff.find(s => s.id === ticket.assigned_to)

  const subscribe = useCallback((reload: () => void) => {
    const channel = supabase.channel('support-messages-' + ticket.id)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'support_messages', filter: 'ticket_id=eq.' + ticket.id }, reload)
      .subscribe()
    return () => { void supabase.removeChannel(channel) }
  }, [ticket.id])

  async function run(action: () => Promise<void>) {
    if (!writable || lock.current) return
    lock.current = true
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save. Please try again.')
      refresh()
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  function save(fields: Partial<Ticket> | { assigned_to: null; status: string }, event: string) {
    void run(async () => {
      const date = new Date().toISOString()
      const timeline = [...(Array.isArray(ticket.timeline) ? ticket.timeline : []), { event, date, by: user?.name || 'Team' }]
      let query = supabase.from('client_notifications').update({ ...fields, timeline, updated_at: date })
        .eq('id', ticket.id).eq('type', 'support').neq('client_id', 'admin')
      // Never overwrite a simultaneous reply or another team member's notes with an old timeline.
      query = ticket.updated_at ? query.eq('updated_at', ticket.updated_at) : query.is('updated_at', null)
      const { data, error } = await query.select('*').maybeSingle()
      if (error) throw new Error('Could not save changes. Please try again.')
      if (!data) throw new Error('This request changed. Review the latest details and try again.')
      apply(data)
      if ('internal_notes' in fields) setDraft(null)
      toast({ title: event })
    })
  }

  const management = (
    <div className="space-y-5 text-sm">
      {error && <p role="alert" className="text-destructive">{error}</p>}
      <div className="grid gap-3 sm:grid-cols-3">
        <Choice label="Status" value={statusOf(ticket)} disabled={!writable || busy}
          onChange={status => save({ status, is_read: true }, 'Status changed to ' + statuses[status])}>
          {Object.entries(statuses).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
        </Choice>
        <Choice label="Priority" disabled={!writable || busy} value={ticket.priority || 'medium'}
          onChange={priority => save({ priority }, 'Priority changed to ' + priorities[priority])}>
          {Object.entries(priorities).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
        </Choice>
        <Choice label="Assigned to" value={ticket.assigned_to || ''} disabled={!writable || busy || !staff.length}
          onChange={id => {
            const member = staff.find(person => person.id === id)
            save({ assigned_to: id || null, status: assignmentStatus(ticket, !!id) },
              member ? 'Assigned to ' + (member.full_name || member.email) : 'Assignment removed')
          }}>
          <option value="">Unassigned</option>
          {ticket.assigned_to && !assignee && <option value={ticket.assigned_to}>Current assignee</option>}
          {staff.map(person => <option key={person.id} value={person.id}>{person.full_name || person.email}</option>)}
        </Choice>
      </div>
      <div className="space-y-2 border-t pt-4">
        <label htmlFor="team-notes" className="font-medium">Private notes</label>
        <p className="text-xs text-muted-foreground">Only your team can see these notes.</p>
        <Textarea id="team-notes" value={draft?.text ?? notes} disabled={!writable || busy} rows={4}
          onChange={e => setDraft(e.target.value === notes ? null : { original: draft?.original ?? notes, text: e.target.value })} />
        {conflict && <div role="alert" className="space-y-2">
          <p>Someone updated these notes. Copy your edits before loading the latest version.</p>
          <Button variant="outline" size="sm" onClick={() => setDraft(null)}>Load latest notes</Button>
        </div>}
        {writable && <Button size="sm" disabled={busy || !changed || conflict} onClick={() => save({ internal_notes: draft?.text }, 'Notes saved')}>Save notes</Button>}
      </div>
      {writable && hasPermission('projects', 'update') && !closed && (
        <details className="border-t pt-4">
          <summary className="cursor-pointer font-medium">Create a task or requirement</summary>
          {!projects.length ? <p className="mt-3 text-muted-foreground">No matching project found for this client.</p> :
            <form className="mt-3 space-y-3" onSubmit={event => {
              event.preventDefault()
              void run(async () => {
                const result = await staffAction('convert', { ticketId: ticket.id, projectId, kind, title: title.trim(), category })
                toast({ title: result.replayed ? 'Already added to project' : kind === 'task' ? 'Project task created' : 'Requirement created' })
                refresh()
              })
            }}>
              <Choice label="Create" value={kind} onChange={setKind} disabled={busy}>
                <option value="task">Project task</option><option value="requirement">Requirement</option>
              </Choice>
              <Choice label="Project" value={projectId} onChange={setProjectId} disabled={busy}>
                <option value="">Choose a project</option>
                {projects.map(p => <option value={p.id} key={p.id}>{p.title}</option>)}
              </Choice>
              <Input aria-label="Title" required maxLength={300} disabled={busy} value={title} onChange={e => setTitle(e.target.value)} />
              {kind === 'requirement' && <Choice label="Category" value={category} onChange={setCategory} disabled={busy}>
                {['Functional', 'Branding', 'Integrations', 'Assets', 'Other'].map(item => <option key={item}>{item}</option>)}
              </Choice>}
              <Button size="sm" disabled={busy || !projects.some(p => p.id === projectId) || !title.trim()}>Create {kind}</Button>
            </form>}
        </details>
      )}
      {resources.bookingUrl && <Button size="sm" asChild variant="outline">
        <a href={resources.bookingUrl} target="_blank" rel="noopener noreferrer"><Calendar />Schedule meeting</a>
      </Button>}
      <details className="border-t pt-4">
        <summary className="cursor-pointer font-medium">Activity</summary>
        {Array.isArray(ticket.timeline) && ticket.timeline.length ? [...ticket.timeline].reverse().map((event, index) =>
          <div key={index} className="mt-3 [overflow-wrap:anywhere]">
            <p>{event?.event?.replaceAll('_', ' ')}</p>
            {event?.notes && event.notes !== event.event && <p>{event.notes}</p>}
            <p className="text-xs text-muted-foreground">{event?.by} · {formatDateTime(event?.date)}</p>
          </div>) : <p className="mt-2 text-muted-foreground">No activity yet.</p>}
      </details>
    </div>
  )

  return <Conversation ticket={ticket} account={user!.id} project={project?.title} client={clientLabel(ticket, resources)}
    management={management} dirty={changed} saving={busy} onDismiss={dismiss} onRefresh={refresh} subscribe={subscribe}
    load={async () => {
      const { data, error } = await supabase.from('support_messages').select('id,sender_role,sender_name,message,created_at,attachments')
        .eq('ticket_id', ticket.id).order('created_at')
      if (error) throw error
      return data || []
    }}
    onReply={writable ? async reply => {
      await staffAction('reply', reply)
      refresh()
    } : undefined} />
}

function SupportList() {
  const { user } = useUser()
  const params = useSearchParams()
  const initialSearch = params.get('search') || params.get('client') || ''
  const [selected, setSelected] = useState<string | null>(params.get('ticket'))
  const { data: resources = empty, mutate: refreshResources } = useSWR(user ? ['support-directory', user.id] : null, loadResources)
  const { data, isLoading, isValidating, error, mutate } = useSWR(user ? ['support-inbox', user.id] : null, loadTickets,
    { refreshInterval: 30000, revalidateOnFocus: true })
  const ticket = data?.find(row => row.id === selected)
  useEffect(() => {
    if (!user || !isSupabaseConfigured()) return
    const channel = supabase.channel('admin-support-inbox')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'client_notifications', filter: 'type=eq.support' },
        () => { void mutate() }).subscribe()
    return () => { void supabase.removeChannel(channel) }
  }, [user, mutate])

  return (
    <div className="min-w-0 space-y-5">
      <PageHeader title="Support" secondaryActions={
        <Button variant="outline" disabled={isValidating} onClick={() => { void mutate(); void refreshResources() }}>
          <RefreshCw className={isValidating ? 'animate-spin' : ''} />Refresh
        </Button>
      } />
      {error && <SectionErrorBanner message="Could not refresh support requests." onRetry={() => void mutate()} />}
      {isLoading || !user ? <SectionLoadingState label="Loading requests…" /> : data &&
        <SupportInbox tickets={data} projects={resources.projects} directory={resources} initialSearch={initialSearch}
          onOpen={row => setSelected(row.id)} />}
      {selected && data && !ticket && <p role="status" className="text-sm">This request is no longer available.</p>}
      {ticket && <AdminRequest key={ticket.id} ticket={ticket} resources={resources}
        dismiss={() => {
          setSelected(null)
          if (params.has('ticket')) {
            const url = new URL(window.location.href)
            url.searchParams.delete('ticket')
            window.history.replaceState(null, '', url)
          }
        }}
        refresh={() => void mutate()}
        apply={saved => { void mutate(rows => rows?.map(row => row.id === saved.id ? saved : row)) }} />}
    </div>
  )
}

function LinkedSupport() {
  const params = useSearchParams()
  return <SupportList key={params.toString()} />
}

export default function SupportPage() {
  return <Suspense fallback={<SectionLoadingState label="Loading support…" />}><LinkedSupport /></Suspense>
}
