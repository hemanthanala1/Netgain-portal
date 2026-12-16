'use client'
import { useState } from 'react'
import { cn } from '@/lib/utils'
import { Button } from './button'
import { UploadPicker } from './upload-picker'
import { X, FileText, File } from '@/components/ui/icons'
import { formatFileSize } from '@/lib/ai-utils'

interface FileUploadProps {
  accept?: string
  multiple?: boolean
  selectedFiles?: File[]
  maxSizeMB?: number | null
  onFilesSelected: (files: File[]) => void | Promise<void>
  className?: string
  disabled?: boolean
  busy?: boolean
  compact?: boolean
  label?: string
  description?: string
}

export function FileUpload({
  accept,
  disabled = false,
  busy = false,
  compact = false,
  multiple = false,
  selectedFiles,
  maxSizeMB = 50,
  onFilesSelected,
  className,
  label = 'Upload Files',
  description = 'Drag & drop files here, or click to browse',
}: FileUploadProps) {
  const [error, setError] = useState('')
  const [processing, setProcessing] = useState(false)
  const [localFiles, setFiles] = useState<File[]>([])
  const files = selectedFiles ?? localFiles

  async function updateFiles(updated: File[]) {
    if (!selectedFiles) setFiles(updated)
    const pending = onFilesSelected(updated)
    if (!pending) return
    setProcessing(true)
    try {
      await pending
    } finally {
      setProcessing(false)
    }
  }

  function handleFiles(newFiles: File[]) {
    const valid = newFiles.filter(file => maxSizeMB === null || file.size <= maxSizeMB * 1024 * 1024)
    setError(valid.length !== newFiles.length ? 'Files over ' + maxSizeMB + ' MB were skipped.' : '')
    if (valid.length) void updateFiles(multiple ? [...files, ...valid] : valid)
  }

  function removeFile(index: number) {
    setError('')
    void updateFiles(files.filter((_, i) => i !== index))
  }

  const getFileIcon = (name: string) => {
    if (name.endsWith('.pdf') || name.endsWith('.doc') || name.endsWith('.docx')) return FileText
    return File
  }

  return (
    <div className={cn('min-w-0 max-w-full space-y-3', className)}>
      <UploadPicker
        fullWidth
        accept={accept}
        multiple={multiple}
        compact={compact}
        count={files.length}
        busy={!!files.length && (busy || processing)}
        disabled={disabled || busy || processing}
        label={files.length ? (multiple ? 'Add more files' : 'Change file') : label}
        description={compact ? undefined : description + (maxSizeMB === null ? '' : ' - Max ' + maxSizeMB + ' MB per file')}
        onPick={handleFiles}
      />

      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      {files.length > 0 && (
        <div className="space-y-2">
          {files.map((file, i) => {
            const Icon = getFileIcon(file.name)
            return (
              <div key={i} className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 rounded-lg border border-border bg-muted/20 px-2 py-1.5 sm:gap-3 sm:px-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gold/10 shrink-0">
                  <Icon className="h-4 w-4 text-gold" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-medium truncate">{file.name}</p>
                  <p className="text-[10px] text-muted-foreground">{formatFileSize(file.size)}</p>
                </div>
                <Button
                  type="button"
                  disabled={disabled || busy || processing}
                  variant="ghost"
                  size="icon"
                  onClick={(e) => { e.stopPropagation(); removeFile(i) }}
                  aria-label={`Remove ${file.name}`}
                  className="size-11 shrink-0 rounded-full text-muted-foreground hover:text-destructive hover:bg-destructive/10 sm:size-9"
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
