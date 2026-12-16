'use client'

import { useEffect, useState } from 'react'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Trash2 } from '@/components/ui/icons'
import { UploadPicker } from '@/components/ui/upload-picker'
import { getInitials } from '@/lib/utils'

const endpoint = '/api/client/avatar'

export function useProfilePhoto(accountId?: string) {
  const [photo, setPhoto] = useState<{ id: string; src: string }>()
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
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
    if (!accountId || busy) return
    setStatus('')
    setError('')
    if (file && (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 3 * 1024 * 1024)) {
      setError('Choose a JPEG, PNG or WebP photo up to 3 MB.')
      return
    }
    setAction(file ? 'upload' : 'remove')
    try {
      const res = await fetch(endpoint, { method: file ? 'POST' : 'DELETE', body: file })
      if (!res.ok) throw new Error((await res.json()).error)
      setPhoto({ id: accountId, src: file ? URL.createObjectURL(await res.blob()) : '' })
      setStatus(file ? 'Photo saved' : 'Photo removed')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update photo')
    } finally {
      setAction(null)
    }
  }
  return { src: current || '', busy, uploading: action === 'upload', error, status, update, loading: !!accountId && photo?.id !== accountId && !error }
}

export function ProfilePicture({ src, name, small = false }: { src: string; name: string; small?: boolean }) {
  return <Avatar className={small ? 'size-9' : 'size-20'}>
    {src && <AvatarImage src={src} alt="" />}
    <AvatarFallback className="bg-orchid/10 font-semibold text-orchid">{getInitials(name)}</AvatarFallback>
  </Avatar>
}

export function PhotoEditor({ photo, name }: { photo: ReturnType<typeof useProfilePhoto>; name: string }) {
  return <div className="flex flex-wrap items-center gap-5 rounded-2xl border bg-card p-5">
    <ProfilePicture name={name} src={photo.src} />
    <div className="space-y-2">
      <h2 className="text-sm font-semibold">Profile photo</h2>
      <p className="text-xs text-muted-foreground">JPEG, PNG or WebP up to 3 MB. Photos are cropped to a square.</p>
      <div className="flex flex-wrap items-center gap-2">
        <UploadPicker compact accept="image/jpeg,image/png,image/webp" label={photo.src ? 'Change photo' : 'Upload photo'}
          busy={photo.uploading} disabled={photo.busy || photo.loading} busyLabel="Updating photo..."
          count={photo.src && photo.status ? 1 : 0} onPick={files => void photo.update(files[0])} />
        {photo.src && <Button size="sm" variant="outline" disabled={photo.busy} onClick={() => photo.update(null)}><Trash2 />Remove</Button>}
      </div>
      {photo.error && <p role="alert" className="text-xs text-destructive">{photo.error}</p>}
      <p role="status" className="text-xs text-orchid">{photo.status}</p>
    </div>
  </div>
}
