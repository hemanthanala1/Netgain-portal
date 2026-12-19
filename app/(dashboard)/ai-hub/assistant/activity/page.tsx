'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { PageHeader } from '@/components/ui/page-header'
import { chatJson } from '@/components/netgain-ai/transport'

type Usage = {
  provider: string; model: string; status: string; created_at: string
  input_tokens: number | null; output_tokens: number | null; total_tokens: number | null
}
const number = (value: number | null) => value == null ? 'Not reported' : value.toLocaleString()

export default function NetgainAIActivityPage() {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ events: Usage[] } | { error: string } | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    void chatJson<{events:Usage[]}>('/activity', { signal: controller.signal }).then(
      value=>{ if(!controller.signal.aborted) setResult(value) },
      error=>{ if(!controller.signal.aborted) setResult({error:error instanceof Error ? error.message : 'Could not load activity.'}) },
    )
    return () => controller.abort()
  }, [attempt])
  return (
    <section className="space-y-5">
      <PageHeader title="Activity & Usage" description="Your recent Netgain AI requests. Token counts only appear when the provider reports them."
        breadcrumbs={[{ label:'Netgain AI', href:'/ai-hub/assistant' }, {label:'Activity & Usage'}]} />
      {!result && <p role="status" className="text-sm text-muted-foreground">Loading activity…</p>}
      {result && 'error' in result && <div className="rounded-xl border bg-card p-4"><p role="alert" className="text-sm">{result.error}</p>
        <Button className="mt-2" size="sm" variant="outline" onClick={()=>{setResult(null);setAttempt(x=>x+1)}}>Retry</Button></div>}
      {result && 'events' in result && (result.events.length === 0
        ? <div className="rounded-xl border bg-card p-6"><p className="font-medium">No model requests yet</p>
          <Link href="/ai-hub/assistant" className="mt-2 inline-block text-sm text-orchid underline">Open Netgain AI</Link></div>
        : <ul className="grid gap-3 sm:grid-cols-2">
          {result.events.map((event,i)=><li key={event.created_at+'-'+i} className="min-w-0 space-y-2 rounded-xl border bg-card p-4">
            <div className="flex flex-wrap justify-between gap-1"><p className="break-all text-sm font-semibold">{event.provider} / {event.model}</p><span className="text-xs capitalize text-muted-foreground">{event.status}</span></div>
            <p className="text-xs text-muted-foreground">{new Date(event.created_at).toLocaleString()}</p>
            <dl className="grid grid-cols-3 gap-2 text-xs"><div><dt className="text-muted-foreground">Input</dt><dd>{number(event.input_tokens)}</dd></div>
              <div><dt className="text-muted-foreground">Output</dt><dd>{number(event.output_tokens)}</dd></div>
              <div><dt className="text-muted-foreground">Total</dt><dd>{number(event.total_tokens)}</dd></div></dl>
          </li>)}
        </ul>)}
    </section>
  )
}
