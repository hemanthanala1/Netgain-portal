'use client'
import { useState, useEffect } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/hooks/use-toast'
import { Mail, MessageSquare, Phone, Send, Loader2 } from '@/components/ui/icons'

interface ShareDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  onSend: (
    methods: string[],
    emailDetails?: { recipient: string; subject: string; message: string },
    whatsappDetails?: { recipient: string; message: string }
  ) => Promise<void>
  initialEmail?: string
  initialSubject?: string
  initialMessage?: string
  initialPhone?: string
  initialWhatsappMessage?: string
}

export function ShareDialog({
  open,
  onOpenChange,
  title,
  onSend,
  initialEmail = '',
  initialSubject = '',
  initialMessage = '',
  initialPhone = '',
  initialWhatsappMessage = ''
}: ShareDialogProps) {
  const [methods, setMethods] = useState<string[]>(['email'])
  const [sending, setSending] = useState(false)
  const { toast } = useToast()

  const seedKey = `${open}|${initialEmail}|${initialSubject}|${initialMessage}|${initialPhone}|${initialWhatsappMessage}`
  const [draft, setDraft] = useState({
    seedKey,
    recipient: initialEmail,
    subject: initialSubject,
    message: initialMessage,
    waRecipient: initialPhone,
    waMessage: initialWhatsappMessage || initialMessage,
  })
  const activeDraft = draft.seedKey === seedKey
    ? draft
    : {
        seedKey,
        recipient: initialEmail,
        subject: initialSubject,
        message: initialMessage,
        waRecipient: initialPhone,
        waMessage: initialWhatsappMessage || initialMessage,
      }
  const { recipient, subject, message, waRecipient, waMessage } = activeDraft
  const setRecipient = (v: string) => setDraft({ ...activeDraft, recipient: v })
  const setSubject = (v: string) => setDraft({ ...activeDraft, subject: v })
  const setMessage = (v: string) => setDraft({ ...activeDraft, message: v })
  const setWaRecipient = (v: string) => setDraft({ ...activeDraft, waRecipient: v })
  const setWaMessage = (v: string) => setDraft({ ...activeDraft, waMessage: v })

  const toggleMethod = (method: string) => {
    setMethods(prev => prev.includes(method) ? prev.filter(m => m !== method) : [...prev, method])
  }

  const handleSend = async () => {
    if (methods.length === 0) {
      toast({ title: 'Select at least one method', variant: 'destructive' })
      return
    }
    setSending(true)
    try {
      const emailDetails = methods.includes('email') ? { recipient, subject, message } : undefined
      const whatsappDetails = methods.includes('whatsapp') ? { recipient: waRecipient, message: waMessage } : undefined
      await onSend(methods, emailDetails, whatsappDetails)
      toast({ title: '✅ Document Shared Successfully', description: `Sent via ${methods.join(', ')}` })
      onOpenChange(false)
    } catch (e: any) {
      toast({ title: 'Failed to send', description: e.message, variant: 'destructive' })
    } finally {
      setSending(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Share Document</DialogTitle>
          <DialogDescription>
            Select how you want to send <strong>{title}</strong> to the client.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <Button
            type="button"
            variant="outline"
            onClick={() => toggleMethod('email')}
            className={`flex items-center justify-start gap-3 h-auto w-full p-4 rounded-xl border-2 transition-all font-normal ${methods.includes('email') ? 'border-gold bg-gold/5 hover:bg-gold/10' : 'border-border hover:border-gold/30'}`}
          >
            <div className={`p-2 rounded-lg ${methods.includes('email') ? 'bg-gold text-gold-foreground' : 'bg-muted text-muted-foreground'}`}><Mail className="h-5 w-5" /></div>
            <div className="text-left">
              <p className="font-semibold text-sm">Send via Email</p>
              <p className="text-xs text-muted-foreground">Send PDF attachment to client email.</p>
            </div>
          </Button>

          {/* Email Composer Fields */}
          {methods.includes('email') && (
            <div className="p-4 rounded-xl border border-border bg-muted/30 space-y-3 mt-2 animate-in fade-in slide-in-from-top-1 duration-200">
              <h4 className="text-sm font-semibold text-foreground">Email Details</h4>
              <div className="space-y-1">
                <Label htmlFor="email-recipient" className="text-xs text-muted-foreground">Recipient Email</Label>
                <Input
                  id="email-recipient"
                  value={recipient}
                  onChange={e => setRecipient(e.target.value)}
                  placeholder="client@example.com"
                  className="bg-background border-input text-sm"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="email-subject" className="text-xs text-muted-foreground">Subject</Label>
                <Input
                  id="email-subject"
                  value={subject}
                  onChange={e => setSubject(e.target.value)}
                  placeholder="Email Subject"
                  className="bg-background border-input text-sm"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="email-message" className="text-xs text-muted-foreground">Message</Label>
                <Textarea
                  id="email-message"
                  value={message}
                  onChange={e => setMessage(e.target.value)}
                  placeholder="Write your message..."
                  className="bg-background border-input text-sm min-h-[120px] resize-y"
                />
              </div>
            </div>
          )}

          <Button
            type="button"
            variant="outline"
            onClick={() => toggleMethod('whatsapp')}
            className={`flex items-center justify-start gap-3 h-auto w-full p-4 rounded-xl border-2 transition-all font-normal ${methods.includes('whatsapp') ? 'border-[#25D366] bg-[#25D366]/5 hover:bg-[#25D366]/10' : 'border-border hover:border-[#25D366]/30'}`}
          >
            <div className={`p-2 rounded-lg ${methods.includes('whatsapp') ? 'bg-[#25D366] text-black' : 'bg-muted text-muted-foreground'}`}><MessageSquare className="h-5 w-5" /></div>
            <div className="text-left">
              <p className="font-semibold text-sm">Send via WhatsApp</p>
              <p className="text-xs text-muted-foreground">Send PDF document &amp; message to client WhatsApp.</p>
            </div>
          </Button>

          {methods.includes('whatsapp') && (
            <div className="p-4 rounded-xl border border-border bg-muted/30 space-y-3 mt-2 animate-in fade-in slide-in-from-top-1 duration-200">
              <h4 className="text-sm font-semibold text-foreground">WhatsApp Details</h4>
              <div className="space-y-1">
                <Label htmlFor="wa-recipient" className="text-xs text-muted-foreground">Recipient WhatsApp Number</Label>
                <Input
                  id="wa-recipient"
                  value={waRecipient}
                  onChange={e => setWaRecipient(e.target.value)}
                  placeholder="+91 9876543210"
                  className="bg-background border-input text-sm"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="wa-message" className="text-xs text-muted-foreground">Message (sent as PDF caption)</Label>
                <Textarea
                  id="wa-message"
                  value={waMessage}
                  onChange={e => setWaMessage(e.target.value)}
                  placeholder="Write your WhatsApp message..."
                  className="bg-background border-input text-sm min-h-[90px] resize-y"
                />
              </div>
            </div>
          )}

          <Button
            type="button"
            variant="outline"
            onClick={() => toggleMethod('sms')}
            className={`flex items-center justify-start gap-3 h-auto w-full p-4 rounded-xl border-2 transition-all font-normal ${methods.includes('sms') ? 'border-blue-500 bg-blue-500/5 hover:bg-blue-500/10' : 'border-border hover:border-blue-500/30'}`}
          >
            <div className={`p-2 rounded-lg ${methods.includes('sms') ? 'bg-blue-700 text-white' : 'bg-muted text-muted-foreground'}`}><Phone className="h-5 w-5" /></div>
            <div className="text-left">
              <p className="font-semibold text-sm">Send via SMS</p>
              <p className="text-xs text-muted-foreground">Send document link via text message.</p>
            </div>
          </Button>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button variant="gold" onClick={handleSend} disabled={sending || methods.length === 0} className="gap-2">
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            Send Now
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

