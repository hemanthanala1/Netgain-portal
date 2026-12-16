'use client'
import { useState, useEffect } from 'react'
import { ActionTile } from '@/components/ui/action-tile'
import { supabase, isSupabaseConfigured } from '@/lib/supabase'
import { PageHeader } from '@/components/ui/page-header'
import { KPICard } from '@/components/ui/kpi-card'

export default function AIHubPage() {
  const [stats, setStats] = useState({ skills: 0, prompts: 0, documents: 0, pendingApprovals: 0 })

  useEffect(() => {
    async function loadStats() {
      if (!isSupabaseConfigured()) return
      try {
        const [skillsRes, promptsRes, docsRes, approvalsRes] = await Promise.all([
          supabase.from('ai_skills').select('id', { count: 'exact', head: true }),
          supabase.from('ai_prompts').select('id', { count: 'exact', head: true }),
          supabase.from('ai_documents').select('id', { count: 'exact', head: true }),
          supabase.from('ai_approvals').select('id', { count: 'exact', head: true }).eq('status', 'pending_review'),
        ])
        setStats({
          skills: skillsRes.count || 0,
          prompts: promptsRes.count || 0,
          documents: docsRes.count || 0,
          pendingApprovals: approvalsRes.count || 0,
        })
      } catch { /* silently fail — tables may not exist yet */ }
    }
    loadStats()
  }, [])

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

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KPICard title="Skills" value={stats.skills} trend="neutral" />
        <KPICard title="Prompts" value={stats.prompts} trend="neutral" />
        <KPICard title="Documents" value={stats.documents} trend="up" />
        <KPICard title="Pending Approvals" value={stats.pendingApprovals} status={stats.pendingApprovals > 0 ? 'Action Needed' : 'Clear'} />
      </div>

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
