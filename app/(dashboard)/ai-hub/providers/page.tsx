'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { PageHeader } from '@/components/ui/page-header'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { PageLoadState } from '@/components/ui/page-load-state'
import { Brain, Gem, Sparkles } from '@/components/ui/icons'
import { supabase } from '@/lib/supabase'

type Provider = { id:'claude'|'openai'|'gemini'; model:string; saved:boolean; isDefault:boolean }
type ProviderStatus = { providers:Provider[]; mayTest:boolean }
const display = { claude:{ name:'Claude', icon:Brain }, openai:{ name:'OpenAI', icon:Sparkles }, gemini:{ name:'Gemini', icon:Gem } } as const
const results: Record<string,string> = {
  available:'The provider confirmed access to this model. No generation request was made.',
  unauthorized:'The provider rejected this key or model access. Check its permissions.',
  model_missing:'The configured model was not found or is unavailable to this account.',
  rate_limit:'The provider rate-limited the check. Try again shortly.',
  invalid_config:'The model or credential is not configured correctly.',
  unavailable:'Could not verify model access. Try again later.',
}

async function providerRequest(query = '', options: RequestInit = {}) {
  const { data, error } = await supabase.auth.getSession()
  if (error || !data.session) throw new Error('Sign in to the team workspace to check providers.')
  const response = await fetch('/api/ai-studio/providers' + query, {
    ...options, cache:'no-store',
    headers:{Authorization:'Bearer ' + data.session.access_token},
  })
  const body=await response.json().catch(()=>null)
  if (!response.ok || !body) throw new Error(typeof body?.error==='string' ? body.error : 'The provider check is unavailable.')
  return body
}

export default function AIProvidersPage() {
  const [status,setStatus]=useState<ProviderStatus|null>(null)
  const [failed,setFailed]=useState(false)
  const [attempt,setAttempt]=useState(0)
  const [checking,setChecking]=useState<Provider['id']|null>(null)
  const [messages,setMessages]=useState<Partial<Record<Provider['id'],string>>>({})
  useEffect(()=>{
    const stop = new AbortController()
    void providerRequest('', {signal:stop.signal}).then(data=>{
      if (!stop.signal.aborted) setStatus(data)
    }).catch(()=>{if (!stop.signal.aborted) setFailed(true)})
    return ()=>stop.abort()
  },[attempt])

  async function test(provider: Provider['id']) {
    if (checking) return
    setChecking(provider)
    setMessages(previous=>({...previous,[provider]:undefined}))
    try {
      const {result}=await providerRequest('?provider='+provider,{method:'POST',signal:AbortSignal.timeout(10000)})
      setMessages(previous=>({...previous,[provider]:results[result]??results.unavailable}))
    } catch(error) {
      setMessages(previous=>({...previous,[provider]:error instanceof Error ? error.message : results.unavailable}))
    } finally { setChecking(null) }
  }

  return <div className="space-y-5">
    <PageHeader title="AI Providers" description="Check the drafting providers available to this workspace."
      breadcrumbs={[{ label:'AI Studio', href:'/ai-hub' },{label:'AI Providers'}]}
      secondaryActions={<Button asChild variant="outline"><Link href="/settings?tab=ai">Open AI Engine settings</Link></Button>} />
    <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">
      Claude, OpenAI and Gemini can draft meeting follow-ups. The built-in template remains available if a provider is not configured.
    </p>
    {!status ? <PageLoadState label="AI providers" failed={failed} onRetry={()=>{setFailed(false);setAttempt(x=>x+1)}} />
    : <div className="grid gap-4 md:grid-cols-3">
      {status.providers.map(provider=>{
        const info=display[provider.id]
        if (!info) return null
        const Icon=info.icon
        return <Card key={provider.id}><CardContent className="space-y-4 p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold"><Icon className="size-5 text-orchid" />{info.name}</div>
            <Badge variant="outline">{provider.saved ? 'Key saved' : 'No saved key'}</Badge>
          </div>
          <p className="break-all text-sm text-muted-foreground">{provider.model}{provider.isDefault?' · Workspace default':''}</p>
          {status.mayTest && <Button type="button" variant="outline" size="sm" disabled={!provider.saved || checking!==null}
            onClick={()=>void test(provider.id)}>{checking===provider.id?'Checking…':'Check model access'}</Button>}
          {messages[provider.id] && <p role="status" className="text-sm text-muted-foreground">{messages[provider.id]}</p>}
        </CardContent></Card>
      })}
    </div>}
  </div>
}
