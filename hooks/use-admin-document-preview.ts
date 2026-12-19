'use client'

import { useEffect, useEffectEvent, useRef } from 'react'
import { useSearchParams } from 'next/navigation'
import { useToast } from '@/hooks/use-toast'
import { ADMIN_DOCUMENT_PREVIEW_PARAM, findAdminPreviewDocument } from '@/lib/admin-document-preview'

export function useAdminDocumentPreview<T extends { id: string }>(
  items: readonly T[],
  sourceState: 'loading' | 'ready' | 'error',
  open: (item: T) => unknown,
) {
  const id = useSearchParams().get(ADMIN_DOCUMENT_PREVIEW_PARAM)
  const handled = useRef<{ id: string; state: 'ready' | 'error' } | null>(null)
  const { toast } = useToast()

  const openRequestedDocument = useEffectEvent((documentId: string) => {
    if (sourceState === 'ready') {
      const item = findAdminPreviewDocument(items, documentId)
      if (item) {
        void open(item)
        return
      }
    }
    toast({
      title: sourceState === 'error' ? 'Could not load the document' : 'Document not found',
      description: sourceState === 'error' ? 'Retry loading this page to try again.' : 'The document may have been removed or you may not have access.',
      variant: 'destructive',
    })
  })

  useEffect(() => {
    if (!id) {
      handled.current = null
      return
    }
    if (sourceState === 'loading') return
    if (handled.current?.id === id && (handled.current.state === 'ready' || sourceState === 'error')) return
    handled.current = { id, state: sourceState }
    openRequestedDocument(id)
  }, [id, sourceState])
}
