'use client'

import { useState, type ReactNode } from 'react'
import { ChevronRight, Search, SlidersHorizontal } from '@/components/ui/icons'
import { Illustration } from '@/components/ui/illustration'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn, formatDate } from '@/lib/utils'
import {
  clientFor, clientLabel, finished, needsReply, priorities, sortedTickets, statusLabel,
  statuses, statusOf, topicLabel, type Directory, type Project, type Ticket,
} from '@/lib/support'

export function Choice({ label, value, onChange, disabled, children }: {
  label: string; value: string; onChange: (value: string) => void; disabled?: boolean; children: ReactNode
}) {
  return (
    <label className="block min-w-0 space-y-1 text-xs font-medium text-muted-foreground">
      <span>{label}</span>
      <select className="block h-10 w-full min-w-0 truncate rounded-lg border border-input bg-card px-2 text-sm font-normal text-foreground focus-ring disabled:opacity-60"
        value={value} onChange={event => onChange(event.target.value)} disabled={disabled}>
        {children}
      </select>
    </label>
  )
}

export function Status({ ticket, admin }: { ticket: Ticket; admin: boolean }) {
  return (
    <span className={cn('inline-flex w-fit shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium',
      finished(ticket) ? 'bg-muted text-muted-foreground' :
      needsReply(ticket, admin) ? 'bg-amber-100 text-amber-900 dark:bg-amber-400/15 dark:text-amber-200' :
      'bg-sky-100 text-sky-900 dark:bg-sky-400/15 dark:text-sky-200')}>
      <span className="size-1.5 rounded-full bg-current" />{statusLabel(ticket, admin)}
    </span>
  )
}

const emptyFilters = { priority: '', project: '', owner: '', client: '', status: '' }
export function SupportInbox({ tickets, projects, directory, onOpen, initialSearch = '' }: {
  tickets: Ticket[]; projects: Project[]; directory?: Directory
  onOpen: (ticket: Ticket) => void; initialSearch?: string
}) {
  const admin = !!directory
  const [search, setSearch] = useState(initialSearch)
  const [group, setGroup] = useState(initialSearch ? 'all' : 'active')
  const [expanded, setExpanded] = useState(false)
  const [filters, setFilters] = useState(emptyFilters)
  const count = Object.values(filters).filter(Boolean).length
  const query = search.trim().toLowerCase()
  function reset() {
    setSearch('')
    setFilters(emptyFilters)
    setGroup('active')
  }
  const projectNames = new Map(projects.map(p => [p.id, p.title]))
  const staff = new Map(directory?.staff.map(s => [s.id, s.full_name || s.email]))
  const clients = new Map<string, string>()
  const rows = sortedTickets(tickets).map(ticket => {
    const client = clientFor(ticket, directory)
    const name = admin ? clientLabel(ticket, directory) : ''
    const key = client?.id || ticket.client_id || ''
    if (admin && key) clients.set(key, name)
    const project = projectNames.get(ticket.project_id || '')
    const owner = ticket.assigned_to ? staff.get(ticket.assigned_to) || 'Assigned' : 'Unassigned'
    return { ticket, name, key, owner, project, client }
  }).filter(({ ticket, name, key, owner, project, client }) =>
    (!filters.priority || filters.priority === (ticket.priority || 'medium')) &&
    (!filters.client || filters.client === key) &&
    (!filters.project || filters.project === ticket.project_id) &&
    (!filters.owner || filters.owner === (ticket.assigned_to || 'unassigned')) &&
    (!filters.status || filters.status === statusOf(ticket)) &&
    (!query || [ticket.title, ticket.message, ticket.reply, topicLabel(ticket), ticket.id, project,
      ...(admin ? [owner, name, client?.name, client?.email, ticket.client_id] : [])]
      .some(value => value?.toLowerCase().includes(query))))
  const groups = [
    { id: 'active', label: 'Active', rows: rows.filter(({ ticket }) => !finished(ticket)) },
    { id: 'reply', label: admin ? 'Needs reply' : 'Needs you', rows: rows.filter(({ ticket }) => needsReply(ticket, admin)) },
    { id: 'done', label: 'Done', rows: rows.filter(({ ticket }) => finished(ticket)) },
    { id: 'all', label: 'All', rows },
  ]
  const selected = groups.find(item => item.id === group)!
  function filter(field: keyof typeof filters, label: string, options: [string, string][]) {
    return (
      <Choice label={label} value={filters[field]} onChange={value => {
        setFilters({ ...filters, [field]: value })
        if (field === 'status' && value) setGroup('all')
      }}>
        <option value="">All</option>
        {options.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
      </Choice>
    )
  }

  return (
    <div className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Request list" className="segments request-groups">
          {groups.map(item => (
            <Button key={item.id} variant="ghost" className="segment" aria-pressed={item.id === group}
              onClick={() => { setGroup(item.id); if (filters.status) setFilters({ ...filters, status: '' }) }}>
              {item.label}{item.id !== 'all' && <span className="segment-count">{item.rows.length}</span>}
            </Button>
          ))}
        </div>
        <div className="flex w-full min-w-0 gap-2 sm:w-auto">
          <div className="relative min-w-0 flex-1 sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-muted-foreground" />
            <Input type="search" aria-label="Search requests" placeholder={admin ? 'Search clients or requests' : 'Search requests'}
              className="h-9 pl-9" value={search} onChange={event => setSearch(event.target.value)} />
          </div>
          {admin && <Button variant="outline" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            <SlidersHorizontal />Filters{count ? ' (' + count + ')' : ''}
          </Button>}
        </div>
      </div>
      {admin && expanded && (
        <div className="grid grid-cols-2 items-end gap-3 rounded-xl border bg-card p-4 sm:grid-cols-3 xl:grid-cols-6">
          {filter('status', 'Status', Object.entries(statuses))}
          {filter('priority', 'Priority', Object.entries(priorities))}
          {filter('client', 'Client', [...clients])}
          {filter('project', 'Project', projects.map(p => [p.id, p.title]))}
          {filter('owner', 'Assigned to', [['unassigned', 'Unassigned'], ...staff])}
          <Button variant="ghost" onClick={reset}>Reset filters</Button>
        </div>
      )}
      <div className="divide-y overflow-hidden rounded-xl border bg-card">
        {selected.rows.length === 0 && (
          <div className="space-y-2 px-4 py-12 text-center text-sm" role="status">
            <Illustration kind="support" className="mx-auto mb-3 size-11" />
            <p className="font-medium">{count || query ? 'No matching requests' : group === 'reply' ? 'You’re all caught up' :
              group === 'done' ? 'No completed requests' : group === 'active' ? 'No active requests' : 'No requests yet'}</p>
            {count || query ? <Button size="sm" variant="outline" onClick={reset}>Clear filters</Button> :
              group === 'active' && rows.length > 0 ? (
                <Button variant="outline" onClick={() => setGroup('done')}>View completed requests</Button>
              ) : !admin && !tickets.length && <p className="text-muted-foreground">Choose New request to ask the team for help.</p>}
          </div>
        )}
        {selected.rows.map(({ ticket, name, owner, project }) => (
          <button key={ticket.id} type="button" onClick={() => onOpen(ticket)}
            className="flex w-full min-w-0 items-center gap-3 px-4 py-4 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5">
            <span className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:gap-5">
              <span className="min-w-0 flex-1 space-y-1">
                <span className="flex items-center gap-2">
                  <span className="truncate text-sm font-semibold">{ticket.title}</span>
                  {['high', 'urgent', 'critical'].includes(ticket.priority || '') &&
                    <span className="text-xs font-medium text-red-700 dark:text-red-300">{priorities[ticket.priority!]}</span>}
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                  {[name, project, topicLabel(ticket), admin && owner].filter(Boolean).join(' · ')}
                </span>
                <span className="block truncate text-[13px] text-muted-foreground">{ticket.reply || ticket.message}</span>
              </span>
              <span className="flex shrink-0 flex-wrap items-center justify-between gap-2 sm:flex-col sm:items-end">
                <Status ticket={ticket} admin={admin} />
                <span className="text-xs text-muted-foreground">{formatDate(ticket.updated_at || ticket.created_at)}</span>
              </span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
          </button>
        ))}
      </div>
    </div>
  )
}
