'use client'

import { useEffect, useRef, useState } from 'react'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Check, Image as PhotoIcon, Trash2 } from '@/components/ui/icons'
import { UploadPicker } from '@/components/ui/upload-picker'
import { getInitials } from '@/lib/utils'
import styles from './photo-removal.module.css'

const endpoint = '/api/client/avatar'

export function useProfilePhoto(accountId?: string) {
  const [photo, setPhoto] = useState<{ id: string; src: string }>()
  const [error, setError] = useState('')
  const [action, setAction] = useState<'upload' | 'remove' | null>(null)
  const busy = !!action
  const current = photo?.id === accountId ? photo?.src : ''
  useEffect(() => {
    if (!accountId) return
    const controller = new AbortController()
    void fetch(endpoint, { cache: 'no-store', signal: controller.signal }).then(async res => {
      if (!res.ok) throw new Error()
      const src = res.status === 204 ? '' : URL.createObjectURL(await res.blob())
      if (!controller.signal.aborted) setPhoto({ id: accountId, src })
      else if (src) URL.revokeObjectURL(src)
    }).catch(() => {
      if (!controller.signal.aborted) setError('Could not load profile photo.')
    })
    return () => controller.abort()
  }, [accountId])

  useEffect(() => {
    return () => { if (current) URL.revokeObjectURL(current) }
  }, [current])

  async function update(file: File | null) {
    if (!accountId || busy) return false
    setError('')
    if (file && (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 3 * 1024 * 1024)) {
      setError('Choose a JPEG, PNG or WebP photo up to 3 MB.')
      return false
    }
    setAction(file ? 'upload' : 'remove')
    try {
      const res = await fetch(endpoint, { method: file ? 'POST' : 'DELETE', body: file })
      if (!res.ok) throw new Error((await res.json()).error)
      setPhoto({ id: accountId, src: file ? URL.createObjectURL(await res.blob()) : '' })
      return true
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update photo')
      return false
    } finally {
      setAction(null)
    }
  }
  return { src: current || '', busy, uploading: action === 'upload', removing: action === 'remove', error, update, loading: !!accountId && photo?.id !== accountId && !error }
}

export function ProfilePicture({ src, name, small = false }: { src: string; name: string; small?: boolean }) {
  return <Avatar className={small ? 'size-9' : 'size-20'}>
    {src && <AvatarImage src={src} alt="" />}
    <AvatarFallback className="bg-orchid/10 font-semibold text-orchid">{getInitials(name)}</AvatarFallback>
  </Avatar>
}

export function PhotoEditor({ photo, name }: { photo: ReturnType<typeof useProfilePhoto>; name: string }) {
  // Action feedback belongs to the editor, not the shared account photo state.
  const [notice, setNotice] = useState<'Photo saved' | 'Photo removed' | null>(null)
  const justRemoved = notice === 'Photo removed'
  const uploadButton = useRef<HTMLButtonElement>(null)
  const restoreFocus = useRef(false)
  useEffect(() => {
    if (!notice) return
    if (justRemoved && restoreFocus.current) {
      uploadButton.current?.focus()
      restoreFocus.current = false
    }
    const timer = window.setTimeout(() => setNotice(null), justRemoved ? 850 : 1500)
    return () => window.clearTimeout(timer)
  }, [justRemoved, notice])

  async function updatePhoto(file: File | null) {
    setNotice(null)
    const saved = await photo.update(file)
    if (saved) setNotice(file ? 'Photo saved' : 'Photo removed')
  }

  const showingRemoval = !!photo.src || photo.removing || justRemoved
  const removalPhase = photo.removing ? 'removing' : justRemoved ? 'removed' : 'idle'

  return <div className="grid min-w-0 gap-4 rounded-2xl border bg-card p-4 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-start sm:gap-5 sm:p-5">
    <ProfilePicture name={name} src={photo.src} />
    <div className="min-w-0 space-y-2">
      <h2 className="text-sm font-semibold">Profile photo</h2>
      <p className="text-xs text-muted-foreground">JPEG, PNG or WebP up to 3 MB. Photos are cropped to a square.</p>
      <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap">
        <UploadPicker compact fullWidth accept="image/jpeg,image/png,image/webp" label={photo.src ? 'Change photo' : 'Upload photo'}
          busy={photo.uploading} disabled={photo.busy || photo.loading} busyLabel="Updating photo…" buttonRef={uploadButton}
          count={photo.src && notice === 'Photo saved' ? 1 : 0} onPick={files => void updatePhoto(files[0])} />
        {showingRemoval && <Button type="button" size="sm" variant="outline"
          className="min-h-12 w-full justify-start gap-2 rounded-xl px-3 text-destructive hover:border-destructive/40 hover:bg-destructive/10 hover:text-destructive disabled:opacity-100 sm:w-auto"
          aria-busy={photo.removing} disabled={photo.busy || justRemoved}
          onClick={event => {
            restoreFocus.current = event.detail === 0
            void updatePhoto(null)
          }}>
          <span className={styles.scene} aria-hidden="true" data-phase={removalPhase}>
            {justRemoved ? <span className={styles.done}><Check /></span> : <>
              <span className={styles.photo}><PhotoIcon /></span>
              <span className={styles.bin}><Trash2 /></span>
            </>}
          </span>
          {photo.removing ? 'Removing photo…' : justRemoved ? 'Removed' : 'Remove photo'}
        </Button>}
      </div>
      {photo.error && <p role="alert" className="text-xs text-destructive">{photo.error}</p>}
      <p role="status" className="text-xs text-orchid">{notice}</p>
    </div>
  </div>
}
