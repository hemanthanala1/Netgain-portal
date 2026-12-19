'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowLeft, Check, Clock, FileText, Loader2, Pencil, X } from '@/components/ui/icons'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { PageHeader } from '@/components/ui/page-header'
import type { ProspectDecision, ProspectPayload, ProspectProposal as Proposal } from '@/lib/netgain-ai/proposals'
import { chatJson } from './transport'

const blankForm = { name: '', email: '', business: '', note: '' }
const labels = { name: 'Prospect name', email: 'Email address', business: 'Business', note: 'Internal note' }
const limits = { name: 120, email: 254, business: 160, note: 1000 }
type FormValues = typeof blankForm
const formatStamp = (value: string) => Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString() : 'Not available'
const errorText = (cause: unknown, fallback: string) => cause instanceof Error && cause.message && cause.name !== 'TimeoutError' ? cause.message : fallback
const stateLabels = { pending: 'Awaiting review', approved: 'Approved draft', rejected: 'Rejected', expired: 'Expired' }

function proposalState(proposal: Proposal, now: number) {
  if (proposal.status !== 'pending') return proposal.status
  const expiry = Date.parse(proposal.expires_at)
  return Number.isFinite(expiry) && expiry > now ? 'pending' : 'expired'
}

export function ProspectProposals() {
  const [form, setForm] = useState<FormValues>(blankForm)
  const [copiedFrom, setCopiedFrom] = useState('')
  const [proposals, setProposals] = useState<Proposal[]>([])
  const [loaded, setLoaded] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [listError, setListError] = useState('')
  const [submissionError, setSubmissionError] = useState('')
  const [decisionError, setDecisionError] = useState<{ id: string; message: string } | null>(null)
  const [notice, setNotice] = useState('')
  const [pending, setPending] = useState<'create' | string | null>(null)
  const [confirm, setConfirm] = useState<{ id: string; decision: ProspectDecision } | null>(null)
  const [clock, setClock] = useState(0)
  const loadRequest = useRef<AbortController | null>(null)
  const writeRequest = useRef<AbortController | null>(null)
  const attempt = useRef<{ id: string; fingerprint: string } | null>(null)
  const nameInput = useRef<HTMLInputElement>(null)

  const refresh = useCallback(async () => {
    loadRequest.current?.abort()
    const controller = new AbortController()
    loadRequest.current = controller
    setRefreshing(true)
    setListError('')
    try {
      const response = await chatJson<{ proposals: Proposal[] }>('/proposals', { signal: controller.signal })
      if (!controller.signal.aborted) {
        setProposals(response.proposals)
        setLoaded(true)
      }
    } catch (cause) {
      if (!controller.signal.aborted) setListError(errorText(cause, 'Could not load the review queue. Try again.'))
    } finally {
      if (!controller.signal.aborted) setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    const start = setTimeout(() => { setClock(Date.now()); void refresh() }, 0)
    const interval = setInterval(() => setClock(Date.now()), 1000)
    return () => {
      clearTimeout(start)
      clearInterval(interval)
      loadRequest.current?.abort()
      writeRequest.current?.abort()
    }
  }, [refresh])

  function editField(field: keyof FormValues, value: string) {
    attempt.current = null
    setForm(previous => ({ ...previous, [field]: value }))
    setSubmissionError('')
  }

  function makeEditedCopy(proposal: Proposal) {
    attempt.current = null
    setForm({ ...blankForm, ...proposal.payload })
    setCopiedFrom(proposal.payload.name)
    setSubmissionError('')
    nameInput.current?.focus()
    nameInput.current?.scrollIntoView({ block: 'center' })
  }

  function replaceInList(proposal: Proposal) {
    setProposals(current => {
      const index = current.findIndex(item => item.id === proposal.id)
      return index === -1 ? [proposal, ...current] : current.map(item => item.id === proposal.id ? proposal : item)
    })
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (writeRequest.current || !loaded || listError) return
    const payload: ProspectPayload = { name: form.name.trim(), email: form.email.trim().toLowerCase() }
    if (form.business.trim()) payload.business = form.business.trim()
    if (form.note.trim()) payload.note = form.note.trim()
    if (!payload.name || !payload.email) {
      setSubmissionError('Enter the prospect’s name and email address.')
      return
    }
    const fingerprint = JSON.stringify(payload)
    const requestId = attempt.current?.fingerprint === fingerprint ? attempt.current.id : crypto.randomUUID()
    attempt.current = { id: requestId, fingerprint }
    setSubmissionError('')
    setNotice('')
    const controller = new AbortController()
    writeRequest.current = controller
    setPending('create')
    try {
      const result = await chatJson<{ proposal: Proposal }>('/proposals', {
        method: 'POST',
        body: JSON.stringify({ requestId, payload }),
        signal: controller.signal,
      })
      if (!controller.signal.aborted) {
        loadRequest.current?.abort()
        setRefreshing(false)
        replaceInList(result.proposal)
        setForm(blankForm)
        setCopiedFrom('')
        attempt.current = null
        setNotice('Private proposal saved. No CRM record was created and no message was sent.')
      }
    } catch (cause) {
      if (!controller.signal.aborted) setSubmissionError(errorText(cause, 'Could not confirm the save. Retry without editing to reuse this request.'))
    } finally {
      if (writeRequest.current === controller) writeRequest.current = null
      if (!controller.signal.aborted) setPending(null)
    }
  }

  async function decide(proposal: Proposal, decision: ProspectDecision) {
    if (writeRequest.current || !loaded || listError || proposalState(proposal, clock) !== 'pending') return
    const controller = new AbortController()
    writeRequest.current = controller
    setPending(proposal.id)
    setDecisionError(null)
    setNotice('')
    try {
      const result = await chatJson<{ proposal: Proposal }>('/proposals/' + encodeURIComponent(proposal.id), {
        method: 'PATCH',
        body: JSON.stringify({ revision: proposal.revision, decision }),
        signal: controller.signal,
      })
      if (!controller.signal.aborted) {
        loadRequest.current?.abort()
        setRefreshing(false)
        replaceInList(result.proposal)
        setConfirm(null)
        setNotice(result.proposal.status === 'approved'
          ? 'Private draft approved. No CRM record was created and no message was sent.'
          : result.proposal.status === 'rejected' ? 'Proposal rejected.' : 'Proposal status refreshed.')
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        setDecisionError({ id: proposal.id, message: errorText(cause, 'Could not confirm this decision. Refresh the queue before trying again.') })
        void refresh()
      }
    } finally {
      if (writeRequest.current === controller) writeRequest.current = null
      if (!controller.signal.aborted) setPending(null)
    }
  }

  const ready = loaded && !listError
  return <div className="space-y-4">
    <PageHeader title="Prospect proposals" description="Prepare and review a private prospect draft before entering anything in CRM."
      secondaryActions={<Button asChild variant="outline" size="sm"><Link href="/ai-hub/assistant"><ArrowLeft />Netgain AI</Link></Button>} />
    <div className="rounded-xl border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
      This workflow is available only in isolated staging. Names, email addresses, and notes stay in the private proposal queue. Approving a draft does not create a CRM record or send a message.
    </div>
    <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(17rem,25rem)_minmax(0,1fr)]">
      <section className="min-w-0 self-start space-y-4 rounded-2xl border bg-card p-4 text-card-foreground sm:p-5" aria-labelledby="new-prospect">
        <h2 id="new-prospect" className="flex items-center gap-2 font-semibold"><FileText className="size-4 text-orchid" aria-hidden="true" />New private proposal</h2>
        {!ready && !listError && <p role="status" className="text-sm text-muted-foreground">Checking whether the proposal workflow is available…</p>}
        {listError && !ready && <p className="text-sm text-muted-foreground">Proposal creation is unavailable. If this is not isolated staging, it stays disabled.</p>}
        {copiedFrom && <p className="break-words text-sm text-muted-foreground">
          Editing a copy of <strong>{copiedFrom}</strong>. The original proposal remains separate and is not changed.
        </p>}
        <form className="space-y-3" onSubmit={submit}>
          <fieldset disabled={!ready || Boolean(pending)} className="min-w-0 space-y-3 disabled:opacity-80">
            <legend className="sr-only">Prospect details</legend>
            {(['name', 'email', 'business'] as const).map(field => <div key={field} className="space-y-1.5">
              <label htmlFor={'prospect-' + field} className="block text-sm font-medium">{labels[field]}
                {field === 'business' && <span className="ml-2 text-xs font-normal text-muted-foreground">Optional</span>}
              </label>
              <Input ref={field === 'name' ? nameInput : undefined} id={'prospect-' + field}
                type={field === 'email' ? 'email' : 'text'} autoComplete="off"
                required={field !== 'business'} maxLength={limits[field]} value={form[field]}
                onChange={event => editField(field, event.target.value)} />
            </div>)}
            <div className="space-y-1.5">
              <label htmlFor="prospect-note" className="block text-sm font-medium">Internal note <span className="ml-2 text-xs font-normal text-muted-foreground">Optional</span></label>
              <Textarea id="prospect-note" value={form.note} maxLength={limits.note} onChange={event => editField('note', event.target.value)} rows={3}
                aria-describedby="prospect-note-help" />
              <p id="prospect-note-help" className="text-xs text-muted-foreground">Do not include passwords, secrets, or unnecessary personal details.</p>
            </div>
            <Button type="submit">{pending === 'create' ? <><Loader2 aria-hidden="true" className="motion-safe:animate-spin" />Saving proposal…</> : 'Save for review'}</Button>
          </fieldset>
          {submissionError && <p role="alert" className="rounded-lg border border-destructive/30 px-3 py-2 text-sm [overflow-wrap:anywhere]">{submissionError}</p>}
        </form>
      </section>

      <section className="min-w-0 space-y-3 rounded-2xl border bg-card p-4 text-card-foreground sm:p-5" aria-labelledby="prospect-review">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="prospect-review" className="font-semibold">Your review queue</h2>
          <Button type="button" variant="outline" size="sm" disabled={refreshing || Boolean(pending)} onClick={() => { void refresh() }}>
            {refreshing ? 'Checking…' : 'Refresh'}
          </Button>
        </div>
        {notice && <p role="status" className="rounded-lg border bg-muted/50 px-3 py-2 text-sm">{notice}</p>}
        {!loaded && refreshing && <p role="status" className="text-sm text-muted-foreground">Loading private proposals…</p>}
        {listError && <p role="alert" className="rounded-lg border border-destructive/30 px-3 py-2 text-sm [overflow-wrap:anywhere]">{listError}</p>}
        {ready && proposals.length === 0 && <p className="py-4 text-sm text-muted-foreground">No private proposals yet. Create one to start a review.</p>}
        {ready && proposals.map(proposal => {
          const status = proposalState(proposal, clock)
          const confirmation = confirm?.id === proposal.id && status === 'pending' ? confirm : null
          return <article key={proposal.id} className="min-w-0 space-y-3 rounded-xl border p-3.5 sm:p-4" aria-label={'Proposal for ' + proposal.payload.name}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <h3 className="font-semibold [overflow-wrap:anywhere]">{proposal.payload.name}</h3>
              <span className={status === 'approved' ? 'rounded-lg bg-orchid-soft px-2 py-1 text-xs font-medium text-orchid' : 'rounded-lg bg-muted px-2 py-1 text-xs font-medium'}>{stateLabels[status]}</span>
            </div>
            <dl className="grid gap-2 sm:grid-cols-2">
              {(['name', 'email', 'business', 'note'] as const).map(field => <div key={field} className={field === 'note' ? 'sm:col-span-2' : undefined}>
                <dt className="text-xs text-muted-foreground">{labels[field]}</dt>
                <dd className="whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{proposal.payload[field] || 'Not provided'}</dd>
              </div>)}
            </dl>
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
              <Clock className="size-3.5" aria-hidden="true" /> <span>Created {formatStamp(proposal.created_at)}</span>
              <span>Review deadline {formatStamp(proposal.expires_at)}</span>
            </p>
            {decisionError?.id === proposal.id && <p role="alert" className="rounded-lg border border-destructive/30 px-3 py-2 text-sm [overflow-wrap:anywhere]">{decisionError.message}</p>}
            {confirmation && <div className="space-y-2 rounded-lg border bg-muted/40 px-3 py-2.5">
              <p className="text-sm">{confirmation.decision === 'approve'
                ? 'Approve the exact details above as a private draft? This will not create a CRM record or send any message.'
                : 'Reject the exact proposal above? It will remain in your queue as rejected.'}</p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" disabled={Boolean(pending)} onClick={() => { void decide(proposal, confirmation.decision) }}>
                  {pending === proposal.id ? 'Working…' : confirmation.decision === 'approve' ? 'Confirm approval' : 'Confirm rejection'}
                </Button>
                <Button type="button" size="sm" variant="ghost" disabled={Boolean(pending)} onClick={() => setConfirm(null)}>Cancel</Button>
              </div>
            </div>}
            <div className="flex flex-wrap gap-2">
              {status === 'pending' && !confirmation && <>
                <Button type="button" size="sm" disabled={Boolean(pending)} onClick={() => { setDecisionError(null); setConfirm({ id: proposal.id, decision: 'approve' }) }}><Check />Review approval</Button>
                <Button type="button" size="sm" variant="outline" disabled={Boolean(pending)} onClick={() => { setDecisionError(null); setConfirm({ id: proposal.id, decision: 'reject' }) }}><X />Review rejection</Button>
              </>}
              <Button type="button" size="sm" variant="ghost" disabled={Boolean(pending)} onClick={() => makeEditedCopy(proposal)}><Pencil />Copy and edit</Button>
            </div>
          </article>
        })}
      </section>
    </div>
  </div>
}
