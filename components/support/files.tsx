'use client'

import { UploadPicker } from '@/components/ui/upload-picker'

import { useRef, useState } from 'react'
import { Download, X } from '@/components/ui/icons'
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
  const [error, setError] = useState('')
  return (
    <div className="min-w-0 space-y-1">
      <UploadPicker compact fullWidth multiple accept={extensions} count={files.length}
        label="Attach files" busy={disabled && files.length > 0} busyLabel="Sending attachments..."
        disabled={disabled || files.length >= 10}
        onPick={picked => {
          const next = [...files, ...picked]
          if (next.length > 10) return setError('Choose up to 10 files.')
          if (next.some(file => !file.size || file.size > 20 * 1024 * 1024 || file.name.length > 255))
            return setError('Choose non-empty files up to 20 MB each with names under 256 characters.')
          if (next.some(file => !extensions.split(',').includes('.' + file.name.split('.').pop()?.toLowerCase())))
            return setError('Choose an image, PDF, text, Office, ZIP or MP4 file.')
          setError('')
          setFiles(next)
        }} />

      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      {files.map((file, index) => (
        <div key={index} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-lg bg-muted/20 pl-2 text-xs">
          <span className="truncate">{file.name}</span>
          <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0 sm:size-9" disabled={disabled}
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
