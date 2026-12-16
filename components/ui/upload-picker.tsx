'use client'

import { useRef, useState, type RefObject } from 'react'
import { cn } from '@/lib/utils'
import { Button } from './button'
import { UploadMotion } from './upload-motion'

type PickerProps = {
  label: string
  description?: string
  accept?: string
  multiple?: boolean
  directory?: boolean
  count?: number
  busy?: boolean
  busyLabel?: string
  disabled?: boolean
  compact?: boolean
  fullWidth?: boolean
  buttonRef?: RefObject<HTMLButtonElement | null>
  spreadsheet?: boolean
  inputRef?: RefObject<HTMLInputElement | null>
  onPick: (files: File[]) => void
}

function matchesAccept(file: File, accept?: string) {
  if (!accept) return true
  const name = file.name.toLowerCase()
  return accept.toLowerCase().split(',').some(entry => {
    const type = entry.trim()
    if (type.startsWith('.')) return name.endsWith(type)
    if (type.endsWith('/*')) return file.type.startsWith(type.slice(0, -1))
    return type === file.type
  })
}

// Use the same visual states for click, keyboard and drag-and-drop. The caller
// owns selection and transfer state, including any server-side validation.
export function UploadPicker({
  label, description, accept, multiple, directory, count = 0, busy, busyLabel = 'Uploading…',
  disabled, compact, fullWidth, buttonRef, spreadsheet, inputRef, onPick,
}: PickerProps) {
  const localInput = useRef<HTMLInputElement>(null)
  const input = inputRef ?? localInput
  const [dragging, setDragging] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [error, setError] = useState('')
  const blocked = disabled || busy

  function choose(list: FileList | null) {
    if (blocked || !list?.length) return
    const files = multiple || directory ? Array.from(list) : [list[0]]
    if (files.some(file => !matchesAccept(file, accept))) {
      setError('Choose a supported file type (' + accept + ').')
      return
    }
    setError('')
    setAttempt(n => n + 1)
    onPick(files)
  }

  return (
    <div className={cn("min-w-0 max-w-full", fullWidth && "w-full sm:w-auto")}
      onDragOver={event => {
        event.preventDefault()
        if (!blocked && !directory && event.dataTransfer.types.includes('Files')) setDragging(true)
      }}
      onDragLeave={event => {
        if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setDragging(false)
      }}
      onDrop={event => {
        event.preventDefault()
        setDragging(false)
        if (!directory) choose(event.dataTransfer.files)
      }}
    >
      <input type="file" hidden ref={input} accept={accept} multiple={multiple || directory} disabled={blocked}
        {...(directory ? { webkitdirectory: '' } : {})}
        onChange={event => {
          choose(event.target.files)
          event.target.value = ''
        }} />
      <Button ref={buttonRef} type="button" variant="outline" disabled={blocked} aria-busy={!!busy}
        aria-label={description ? label + '. ' + description : label}
        onClick={() => input.current?.click()}
        className={cn(
          'h-auto max-w-full whitespace-normal rounded-xl transition-colors disabled:opacity-100',
          compact ? 'min-h-12 justify-start gap-2 px-3 py-1 text-left' : 'w-full flex-col gap-1 border-2 border-dashed p-5 text-center',
          fullWidth && 'w-full',
          dragging ? 'border-orchid bg-orchid/10' : 'border-border hover:border-orchid/50 hover:bg-muted/40',
          disabled && !busy && 'opacity-60'
        )}>
        <span className={compact ? 'relative block size-9 shrink-0' : 'contents'}>
          <span className={compact ? 'absolute left-0 top-0 origin-top-left scale-[.33]' : 'contents'}>
            <UploadMotion key={attempt} spreadsheet={spreadsheet}
              phase={busy ? 'busy' : dragging ? 'drag' : count ? 'ready' : 'idle'}
              detail={!compact && count ? count + (count === 1 ? ' file' : ' files') : undefined} />
          </span>
        </span>
        <span className="min-w-0 max-w-full [overflow-wrap:anywhere]">
          <span role="status" className="block text-sm font-medium">{busy ? busyLabel : label}</span>
          {!busy && description && <span className="mt-0.5 block text-xs text-muted-foreground">{description}</span>}
        </span>
      </Button>
      {error && <p role="alert" className="mt-1 text-xs text-destructive">{error}</p>}
    </div>
  )
}
