'use client'

import { FormActions } from '@/components/ui/form-actions'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'

// Use the same Dialog primitive as the parent so only the top dialog traps focus.
export function ConfirmAction({ action, cancel, confirm }: {
  action: 'close' | 'discard'; cancel: () => void; confirm: () => void
}) {
  const close = action === 'close'
  return (
    <Dialog open onOpenChange={open => { if (!open) cancel() }}>
      <DialogContent role="alertdialog" className="max-w-sm bg-card">
        <DialogTitle>{close ? 'Close this request?' : 'Discard unsaved changes?'}</DialogTitle>
        <DialogDescription>
          {close ? 'You can still read the conversation. To get more help, you’ll need a new request.' : 'Your draft will be lost.'}
        </DialogDescription>
        <FormActions>
          <Button variant="outline" onClick={cancel}>Cancel</Button>
          <Button variant="destructive" onClick={confirm}>{close ? 'Close request' : 'Discard'}</Button>
        </FormActions>
      </DialogContent>
    </Dialog>
  )
}
