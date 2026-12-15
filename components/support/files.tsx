'use client'

import { useRef, useState } from 'react'
import { Download, Paperclip, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { sendSupport, validFileLink, type Attachment } from '@/lib/support'

const extensions = '.pdf,.png,.jpg,.jpeg,.webp,.txt,.csv,.docx,.xlsx,.pptx,.zip,.mp4'

export function FileLinks({ files }: { files?: Attachment[] }) {
  if (!Array.isArray(files) || !files.length) return null
  return (
    <div className="flex min-w-0 flex-wrap gap-2">
      {files.map((file, index) => validFileLink(file?.url) ?
        <a key={index} href={file.url} target="_blank" rel="noopener noreferrer"
          className="flex max-w-full items-center gap-2 rounded-lg border bg-card px-2 py-1.5 text-xs hover:underline">
          <Download className="size-3.5 shrink-0" /><span className="truncate">{file.name || 'Download file'}</span>
        </a> : <span key={index} className="text-xs">Attachment unavailable</span>)}
    </div>
  )
}

export function FilePicker({ files, setFiles, disabled }: {
  files: File[]; setFiles: (files: File[]) => void; disabled: boolean
}) {
  const input = useRef<HTMLInputElement>(null)
  const [error, setError] = useState('')
  return (
    <div className="min-w-0 space-y-1">
      <input type="file" multiple hidden accept={extensions} ref={input} disabled={disabled}
        onChange={e => {
          const next = [...files, ...Array.from(e.target.files || [])]
          e.target.value = ''
          if (next.length > 10) return setError('Choose up to 10 files.')
          if (next.some(file => !file.size || file.size > 20 * 1024 * 1024 || file.name.length > 255))
            return setError('Choose non-empty files up to 20 MB each with names under 256 characters.')
          if (next.some(file => !extensions.split(',').includes('.' + file.name.split('.').pop()?.toLowerCase())))
            return setError('Choose an image, PDF, text, Office, ZIP or MP4 file.')
          setError('')
          setFiles(next)
        }} />
      <Button type="button" variant="outline" size="sm" disabled={disabled || files.length >= 10} onClick={() => input.current?.click()}>
        <Paperclip />Attach files
      </Button>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      {files.map((file, index) => (
        <div key={index} className="flex min-w-0 items-center gap-1 text-xs">
          <span className="truncate">{file.name}</span>
          <Button type="button" variant="ghost" size="icon" className="size-7 shrink-0" disabled={disabled}
            aria-label={'Remove ' + file.name} onClick={() => { setFiles(files.filter((_, i) => index !== i)); setError('') }}>
            <X />
          </Button>
        </div>
      ))}
    </div>
  )
}

// Reuse completed uploads on retries, but never across projects or different File objects.
export function useSupportUploads() {
  const uploaded = useRef(new WeakMap<File, { project: string; url: string }>())
  return async (files: File[], project?: string) => {
    const attachments: Attachment[] = []
    for (const file of files) {
      if (!project) throw new Error('Select a project before attaching files.')
      let saved = uploaded.current.get(file)
      if (saved?.project !== project) {
        const form = new FormData()
        form.append('file', file)
        form.append('projectId', project)
        form.append('category', 'Support')
        const result = await sendSupport('/api/project-files/upload', form)
        if (!result.url) throw new Error('Upload failed. Please try again.')
        saved = { project, url: result.url }
        uploaded.current.set(file, saved)
      }
      attachments.push({ name: file.name, url: saved.url })
    }
    return attachments
  }
}
