'use client'

import { useEffect, useMemo, useState } from 'react'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { supabase, isSupabaseConfigured } from '@/lib/supabase'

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

  useEffect(() => {
    let active = true
    const load = async () => {
      if (!isSupabaseConfigured()) {
        setLoaded(true)
        return
      }
      try {
        const { data, error } = await supabase.from('projects').select('id, title, client').order('created_at', { ascending: false })
        if (active && !error && data) setProjects(data as ProjectOption[])
      } catch {
        // Keep the document form usable when project lookup is temporarily unavailable.
      } finally {
        if (active) setLoaded(true)
      }
    }
    void load()
    return () => { active = false }
  }, [])

  const clientProjects = useMemo(() => {
    const clientKey = normalize(clientName)
    return clientKey ? projects.filter(project => normalize(project.client || '') === clientKey) : []
  }, [clientName, projects])

  useEffect(() => {
    if (loaded && value && !clientProjects.some(project => project.id === value)) onChange('')
  }, [clientProjects, loaded, onChange, value])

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
            <SelectItem key={project.id} value={project.id}>{project.title}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      <p className="text-[11px] text-muted-foreground">
        {clientProjects.length > 0
          ? 'Link this quotation, scope, agreement, or invoice to the same project. The project value counts once; invoices track billing separately.'
          : loaded
            ? 'No project found for this client. Create the project first, then link its quotation, scope, agreement, and invoices here.'
            : 'Loading this client’s projects…'}
      </p>
    </div>
  )
}
