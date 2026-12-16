'use client'

import React, { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { supabase, isSupabaseConfigured } from '@/lib/supabase'
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from './command'
import { Badge } from './badge'
import { usePermissions } from '@/hooks/use-permissions'
import {
  FileText,
  FolderKanban,
  Users,
  Calendar,
  Briefcase,
  Zap,
  HelpCircle,
} from '@/components/ui/icons'

interface SearchItem {
  id: string
  title: string
  subtitle: string
  category: 'Clients' | 'Projects' | 'Documents' | 'Meetings' | 'Services' | 'Actions'
  link: string
  permission?: string
}

const QUICK_ACTIONS: SearchItem[] = [
  { id: 'act-1', title: 'Create Client', subtitle: 'Add a new client to the CRM', category: 'Actions', link: '/crm?autoOpen=true', permission: 'crm:create' },
  { id: 'act-2', title: 'Create Quotation', subtitle: 'Generate a new client quotation', category: 'Actions', link: '/documents/quotations?autoOpen=true', permission: 'documents:create' },
  { id: 'act-3', title: 'Create Invoice', subtitle: 'Generate a tax invoice', category: 'Actions', link: '/documents/invoices?autoOpen=true', permission: 'documents:create' },
  { id: 'act-4', title: 'Create SOW', subtitle: 'Draft a new Scope of Work document', category: 'Actions', link: '/documents/sow?autoOpen=true', permission: 'documents:create' },
  { id: 'act-5', title: 'Create Agreement', subtitle: 'Draft a service agreement or contract', category: 'Actions', link: '/documents/agreements?autoOpen=true', permission: 'documents:create' },
  { id: 'act-6', title: 'Create Project', subtitle: 'Initialize a project strategy workspace', category: 'Actions', link: '/projects?autoOpen=true', permission: 'projects:create' },
  { id: 'act-7', title: 'Create Meeting', subtitle: 'Schedule calendar event or appointment', category: 'Actions', link: '/meetings?autoOpen=true', permission: 'meetings:create' },
  { id: 'act-8', title: 'Open Dashboard', subtitle: 'View system health & core metrics', category: 'Actions', link: '/dashboard' },
]

const categoryIcons: Record<string, React.ComponentType<{ className?: string }>> = {
  Clients: Users,
  Projects: FolderKanban,
  Documents: FileText,
  Meetings: Calendar,
  Services: Briefcase,
  Actions: Zap,
}

export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<SearchItem[]>(QUICK_ACTIONS)
  const [loading, setLoading] = useState(false)
  const router = useRouter()
  const { hasPermission, permissions, role } = usePermissions()
  const permissionKey = permissions.join('|')

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        setOpen((o) => !o)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  useEffect(() => {
    if (!open) return

    async function loadSearchData() {
      setLoading(true)
      const searchItems: SearchItem[] = QUICK_ACTIONS.filter(item => {
        if (!item.permission) return true
        const [module, operation] = item.permission.split(':')
        return hasPermission(module, operation)
      })

      if (isSupabaseConfigured()) {
        try {
          const [clients, projects, meetings, services, quotations, invoices, sows, agreements] = await Promise.all([
            hasPermission('crm', 'read') ? supabase.from('crm_clients').select('id, name, business') : Promise.resolve({ data: null }),
            hasPermission('projects', 'read') ? supabase.from('projects').select('id, title, client') : Promise.resolve({ data: null }),
            hasPermission('meetings', 'read') ? supabase.from('meetings').select('id, client_name, event_type') : Promise.resolve({ data: null }),
            hasPermission('services', 'read') ? supabase.from('services').select('id, name').eq('status', 'active') : Promise.resolve({ data: null }),
            hasPermission('documents', 'read') ? supabase.from('quotations').select('id, doc_id, client') : Promise.resolve({ data: null }),
            hasPermission('documents', 'read') ? supabase.from('invoices').select('id, doc_id, client') : Promise.resolve({ data: null }),
            hasPermission('documents', 'read') ? supabase.from('sows').select('id, doc_id, client') : Promise.resolve({ data: null }),
            hasPermission('documents', 'read') ? supabase.from('agreements').select('id, doc_id, client') : Promise.resolve({ data: null }),
          ])

          clients.data?.forEach((c) =>
            searchItems.push({
              id: `c-${c.id}`,
              title: c.business || c.name,
              subtitle: `Client Contact: ${c.name}`,
              category: 'Clients',
              link: `/crm/${c.id}`,
              permission: 'crm:read',
            })
          )
          projects.data?.forEach((p) =>
            searchItems.push({
              id: `p-${p.id}`,
              title: p.title,
              subtitle: `Project — Client: ${p.client}`,
              category: 'Projects',
              link: `/projects?projectId=${p.id}`,
              permission: 'projects:read',
            })
          )
          meetings.data?.forEach((m) =>
            searchItems.push({
              id: `m-${m.id}`,
              title: `${m.event_type || 'Meeting'} with ${m.client_name}`,
              subtitle: 'Calendar Appointment',
              category: 'Meetings',
              link: '/meetings',
              permission: 'meetings:read',
            })
          )
          services.data?.forEach((s) =>
            searchItems.push({
              id: `s-${s.id}`,
              title: s.name,
              subtitle: 'Services Catalog',
              category: 'Services',
              link: '/services',
              permission: 'services:read',
            })
          )

          const addDoc = (arr: any[] | null, type: string, path: string) => {
            arr?.forEach((d) =>
              searchItems.push({
                id: `${type}-${d.id}`,
                title: d.doc_id || `${type} Document`,
                subtitle: `Document — Client: ${d.client}`,
                category: 'Documents',
                link: path,
                permission: 'documents:read',
              })
            )
          }
          addDoc(quotations.data, 'Quotation', '/documents/quotations')
          addDoc(invoices.data, 'Invoice', '/documents/invoices')
          addDoc(sows.data, 'SOW', '/documents/sow')
          addDoc(agreements.data, 'Agreement', '/documents/agreements')
        } catch (err) {
          console.error('Error loading search index:', err)
        }
      }
      setItems(searchItems)
      setLoading(false)
    }

    loadSearchData()
  }, [open, permissionKey, role])

  const grouped = React.useMemo(() => {
    const map = new Map<string, SearchItem[]>()
    items.forEach((item) => {
      if (item.permission) {
        const [module, operation] = item.permission.split(':')
        if (!hasPermission(module, operation)) return
      }
      const list = map.get(item.category) || []
      list.push(item)
      map.set(item.category, list)
    })
    return Array.from(map.entries())
  }, [items, hasPermission])

  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <CommandInput placeholder="Search clients, projects, documents or run action..." />
      <CommandList className="max-h-[380px]">
        <CommandEmpty>
          {loading ? 'Loading records...' : 'No matching records or actions found.'}
        </CommandEmpty>
        {grouped.map(([category, groupItems]) => {
          const Icon = categoryIcons[category] || HelpCircle
          return (
            <CommandGroup key={category} heading={category}>
              {groupItems.slice(0, 12).map((item) => (
                <CommandItem
                  key={item.id}
                  value={`${item.title} ${item.subtitle} ${item.category}`}
                  onSelect={() => {
                    setOpen(false)
                    router.push(item.link)
                  }}
                  className="flex items-center justify-between gap-3 py-2.5 cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="p-1.5 rounded-md bg-muted text-primary shrink-0">
                      <Icon className="h-3.5 w-3.5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-foreground truncate">{item.title}</p>
                      <p className="text-[11px] text-muted-foreground truncate">{item.subtitle}</p>
                    </div>
                  </div>
                  <Badge variant="outline" className="text-[10px] shrink-0">
                    {item.category}
                  </Badge>
                </CommandItem>
              ))}
            </CommandGroup>
          )
        })}
      </CommandList>
    </CommandDialog>
  )
}
