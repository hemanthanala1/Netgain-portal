'use client'

import { useEffect, useMemo, useState } from 'react'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { supabase, isSupabaseConfigured } from '@/lib/supabase'
import { useCRMClients } from '@/hooks/use-crm-clients'

type ProjectOption = { id: string; title: string; client: string }

interface ProjectAssociationFieldProps {
  clientName: string
  value: string
  onChange: (projectId: string) => void
}

const normalize = (value: string) => value.trim().toLocaleLowerCase().replace(/\s+/g, ' ')

export function ProjectAssociationField({ clientName, value, onChange }: ProjectAssociationFieldProps) {
  const [projects, setProjects] = useState<ProjectOption[]>([])
  const [loaded, setLoaded] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const { clients, loading: clientsLoading } = useCRMClients()

  useEffect(() => {
    let active = true
    const load = async () => {
      if (!isSupabaseConfigured()) {
        setLoaded(true)
        return
      }
      try {
        const { data, error } = await supabase.from('projects').select('id, title, client').order('created_at', { ascending: false })
        if (error) throw error
        if (active && data) {
          setProjects(data as ProjectOption[])
          setLoadError(false)
        }
      } catch {
        if (active) setLoadError(true)
      } finally {
        if (active) setLoaded(true)
      }
    }
    void load()

    const channel = isSupabaseConfigured()
      ? supabase.channel(`document-project-options-${Math.random().toString(36).slice(2)}`)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'projects' }, () => { void load() })
          .subscribe()
      : null
    const refreshOnFocus = () => { void load() }
    window.addEventListener('focus', refreshOnFocus)

    return () => {
      active = false
      window.removeEventListener('focus', refreshOnFocus)
      if (channel) void supabase.removeChannel(channel)
    }
  }, [])

  const clientProjects = useMemo(() => {
    const clientKey = normalize(clientName)
    if (!clientKey) return []

    const crmAliases = clients
      .filter(client => normalize(client.name || '') === clientKey || normalize(client.business || '') === clientKey)
      .flatMap(client => [client.name, client.business])
      .map(normalize)
      .filter(Boolean)
    const clientKeys = new Set([clientKey, ...crmAliases])

    return projects.filter(project =>
      clientKeys.has(normalize(project.client || '')) || clientKeys.has(normalize(project.title || ''))
    )
  }, [clientName, clients, projects])

  useEffect(() => {
    if (loaded && !loadError && !clientsLoading && value && !clientProjects.some(project => project.id === value)) onChange('')
  }, [clientProjects, clientsLoading, loaded, loadError, onChange, value])

  return (
    <div className="space-y-1.5">
      <Label>Linked Project</Label>
      <Select value={value || 'unlinked'} onValueChange={next => onChange(next === 'unlinked' ? '' : next)}>
        <SelectTrigger>
          <SelectValue placeholder="Select a project" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="unlinked">No linked project</SelectItem>
          {clientProjects.map(project => (
            <SelectItem key={project.id} value={project.id}>
              {project.title}{project.client ? ` · ${project.client}` : ''}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <p className="text-[11px] text-muted-foreground">
        {loadError
          ? 'Could not load projects right now. Any existing project link will be preserved; try again shortly.'
          : clientProjects.length > 0
          ? 'Link this quotation, scope, agreement, or invoice to the same project. The project value counts once; invoices track billing separately.'
          : loaded
            ? 'No project found for this client. Create the project first, then link its quotation, scope, agreement, and invoices here.'
            : 'Loading this client’s projects…'}
      </p>
    </div>
  )
}
