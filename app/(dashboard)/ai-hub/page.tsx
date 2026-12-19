'use client'
import { useState, useEffect } from 'react'
import { ActionTile } from '@/components/ui/action-tile'
import { supabase, isSupabaseConfigured } from '@/lib/supabase'
import { PageHeader } from '@/components/ui/page-header'
import { PageLoadState } from '@/components/ui/page-load-state'
import { withPortalLoadDeadline } from '@/lib/portal-load'
import { AI_PROMPT_LIBRARY_STATUS } from '@/lib/ai-prompt-scope'
import { KPICard } from '@/components/ui/kpi-card'

export default function AIHubPage() {
  const [stats, setStats] = useState<{ skills: number; prompts: number; documents: number; pendingApprovals: number } | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    async function loadStats() {
      try {
        if (!isSupabaseConfigured()) throw new Error('AI Hub data source unavailable')
        const [skills, prompts, documents, approvals] = await withPortalLoadDeadline(signal => Promise.all([
          supabase.from('ai_skills').select('id', { count: 'exact', head: true }).abortSignal(signal),
          supabase.from('ai_prompts').select('id', { count: 'exact', head: true }).eq('status', AI_PROMPT_LIBRARY_STATUS).abortSignal(signal),
          supabase.from('ai_documents').select('id', { count: 'exact', head: true }).abortSignal(signal),
          supabase.from('ai_approvals').select('id', { count: 'exact', head: true }).eq('status', 'pending_review').abortSignal(signal),
        ]))
        if (!active) return
        if ([skills, prompts, documents, approvals].some(result => result.error || result.count === null)) {
          throw new Error('Incomplete AI Hub totals')
        }
        setStats({
          skills: skills.count!,
          prompts: prompts.count!,
          documents: documents.count!,
          pendingApprovals: approvals.count!,
        })
      } catch {
        if (active) setFailed(true)
      }
    }
    void loadStats()
    return () => { active = false }
  }, [attempt])

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Hub"
        description="Central AI workspace — skills, prompts, knowledge base, and document generation engines."
        breadcrumbs={[
          { label: 'AI Studio' },
          { label: 'AI Hub Dashboard' }
        ]}
      />

      <section aria-labelledby="netgain-ai-title" className="rounded-2xl border border-orchid/30 bg-orchid-soft/50 p-4 sm:p-5">
        <h2 id="netgain-ai-title" className="mb-2 text-lg font-semibold tracking-tight">Netgain AI</h2>
        <p className="mb-4 text-sm text-muted-foreground">Private assistant for drafting and authorized client lookups. Existing AI Studio workflows stay available below.</p>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <ActionTile kind="chat" title="Open Netgain AI" detail="Chat, drafts and conversation history" href="/ai-hub/assistant" />
          <ActionTile kind="document" title="Prospect approvals" detail="Review private CRM drafts" href="/ai-hub/assistant/prospects" />
          <ActionTile kind="chart" title="Activity & Usage" detail="Your recent requests and reported token counts" href="/ai-hub/assistant/activity" />
        </div>
      </section>

      {/* Stats */}
      {stats ? <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KPICard title="Skills" value={stats.skills} trend="neutral" />
        <KPICard title="Prompts" value={stats.prompts} trend="neutral" />
        <KPICard title="Documents" value={stats.documents} trend="up" />
        <KPICard title="Pending Approvals" value={stats.pendingApprovals} status={stats.pendingApprovals > 0 ? 'Action Needed' : 'Clear'} />
      </div> : <PageLoadState label="AI Hub totals" failed={failed} onRetry={() => { setFailed(false); setAttempt(n => n + 1) }} />}

      <section>
        <h2 className="mb-3 text-lg font-semibold tracking-tight">Library and settings</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <ActionTile kind="spark" title="Skills" detail="Download skills for Claude" href="/ai-hub/skills" />
          <ActionTile kind="chat" title="Prompts" detail="Find and reuse prompts" href="/ai-hub/prompts" />
          <ActionTile kind="folder" title="Knowledge base" detail="Brand guides, files and templates" href="/ai-hub/knowledge" />
          <ActionTile kind="settings" title="AI providers" detail="Manage your connections" href="/settings?tab=ai" />
        </div>
      </section>
      <section>
        <h2 className="mb-3 text-lg font-semibold tracking-tight">Tools</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <ActionTile kind="chart" title="Campaign strategy" detail="Plan a marketing campaign" href="/campaign-strategy" />
          <ActionTile kind="document" title="Product requirements" detail="Outline a development project" href="/prd" />
          <ActionTile kind="folder" title="Marketing reports" detail="Review campaign performance" href="/marketing" />
        </div>
      </section>
      <details className="rounded-2xl border bg-card p-5">
        <summary className="cursor-pointer font-semibold">How to create a document with Claude</summary>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-muted-foreground">
          <li>Choose a tool and enter your project details to generate a prompt.</li>
          <li>Download the matching skill and import it into Claude.</li>
          <li>Paste your prompt into Claude, then upload the finished document here.</li>
        </ol>
      </details>
    </div>
  )
}
