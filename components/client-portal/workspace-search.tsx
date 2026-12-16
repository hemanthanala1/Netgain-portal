'use client'

import { useState } from 'react'
import { FileText, Folder, Search } from '@/components/ui/icons'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import type { ClientDoc, ClientProject } from './types'

type Props = {
  docs: ClientDoc[]
  projects: ClientProject[]
  loading: boolean
  onDocument: (doc: ClientDoc) => void
  onProject: (project: string) => void
}

export function WorkspaceSearch({ docs, projects, loading, onDocument, onProject }: Props) {
  const [open, setOpen] = useState(false)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" aria-label="Search projects and documents"
          className="size-9 p-0 text-muted-foreground md:w-48 md:justify-start md:px-3">
          <Search /><span className="hidden md:inline">Search workspace</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="gap-0 overflow-hidden bg-popover p-0" aria-describedby={undefined}>
        <DialogTitle className="sr-only">Search workspace</DialogTitle>
        <Command>
          <CommandInput className="h-14 pr-8" placeholder="Project, document or invoice" />
          <CommandList className="max-h-[min(360px,50dvh)]">
            <CommandEmpty>{loading ? 'Loading workspace…' : 'No matching projects or documents.'}</CommandEmpty>
            <CommandGroup heading="Projects">
              {projects.map(project => (
                <CommandItem className="cursor-pointer py-3" key={project.id} value={project.id} keywords={[project.title]}
                  onSelect={() => { setOpen(false); onProject(project.id) }}>
                  <Folder /><span className="truncate">{project.title}</span>
                </CommandItem>
              ))}
            </CommandGroup>
            <CommandGroup heading="Documents and invoices">
              {docs.map(doc => (
                <CommandItem className="cursor-pointer py-3" key={doc.type + doc.id} value={doc.type + doc.id}
                  keywords={[doc.title, doc.type, doc.docId || '']}
                  onSelect={() => { setOpen(false); onDocument(doc) }}>
                  <FileText /><span className="truncate">{doc.title}</span>
                  <span className="ml-auto shrink-0 text-xs text-muted-foreground">{doc.docId || doc.type}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  )
}