'use client'
import { useParams, useSearchParams } from 'next/navigation'

import { useState, useEffect, Suspense } from 'react'
import Link from 'next/link'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useToast } from '@/hooks/use-toast'
import { usePermissions } from '@/hooks/use-permissions'
import { PermissionDeniedState } from '@/components/ui/permission-denied'
import { AdsDashboard } from '@/components/ads/ads-dashboard'
import {
  ArrowLeft,
  CheckCircle2,
  XCircle,
  FileSpreadsheet,
  Loader2,
} from '@/components/ui/icons'
import type { AdsReportRecord } from '@/lib/ads/types'
import { supabase } from '@/lib/supabase'

function PerformanceReportDetailContent({ id }: { id: string }) {
  const { hasPermission } = usePermissions()
  const { toast } = useToast()
  const fromMarketing = useSearchParams().get('from') === 'marketing'
  const backUrl = fromMarketing ? '/reports?tab=marketing' : '/reports?tab=performance'
  const backLabel = fromMarketing ? 'Back to Marketing' : 'Back to Performance'

  const [report, setReport] = useState<AdsReportRecord | null>(null)
  const [loading, setLoading] = useState<boolean>(true)
  const [error, setError] = useState<string | null>(null)
  const [toggling, setToggling] = useState<boolean>(false)

  const canRead = hasPermission('ads', 'read')
  const canManage = hasPermission('ads', 'create')

  const fetchDetail = async () => {
    try {
      setLoading(true)
      const session = (await supabase.auth.getSession()).data.session
      const headers: Record<string, string> = {}
      if (session?.access_token) {
        headers['Authorization'] = `Bearer ${session.access_token}`
      }
      const res = await fetch(`/api/ads/reports/${id}?metadata=1`, {
        headers,
        credentials: 'include'
      })
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Failed to fetch report')
      }
      setReport(data.report)
    } catch (err: any) {
      setError(err.message || 'Report not found.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (id) {
      let active = true
      queueMicrotask(() => {
        if (active) void fetchDetail()
      })
      const refresh = () => { if (active) void fetchDetail() }
      window.addEventListener('ads-publication', refresh)
      return () => { active = false; window.removeEventListener('ads-publication', refresh) }
    }
  }, [id])

  const handleTogglePublish = async () => {
    if (!report) return
    const nextStatus = !report.published_to_client
    setToggling(true)
    try {
      const session = (await supabase.auth.getSession()).data.session
      const headers: Record<string, string> = { 'Content-Type': 'application/json' }
      if (session?.access_token) {
        headers['Authorization'] = `Bearer ${session.access_token}`
      }
      const res = await fetch(`/api/ads/reports/${report.id}`, {
        method: 'PATCH',
        headers,
        credentials: 'include',
        body: JSON.stringify({ published: nextStatus })
      })
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update publication')
      }

      setReport((prev) => (prev ? { ...prev, published_to_client: nextStatus } : prev))
      toast({
        title: nextStatus ? 'Published to Client' : 'Unpublished',
        description: nextStatus
          ? `${report.report_name} is now viewable by ${report.client?.name || 'the client'} in the client portal.`
          : `${report.report_name} is now hidden from the client portal.`
      })
    } catch (err: any) {
      toast({
        title: 'Action Failed',
        description: err.message || 'Could not update publication status.',
        variant: 'destructive'
      })
    } finally {
      setToggling(false)
    }
  }

  if (!canRead) {
    return <PermissionDeniedState />
  }

  if (loading) {
    return (
      <div className="p-16 text-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary mx-auto mb-2" />
        <p className="text-xs text-muted-foreground font-medium">Loading report showcase...</p>
      </div>
    )
  }

  if (error || !report) {
    return (
      <div className="space-y-4">
        <Button variant="ghost" size="sm" asChild className="text-xs gap-1.5">
          <Link href={backUrl}>
            <ArrowLeft className="h-4 w-4" /> {backLabel}
          </Link>
        </Button>
        <Card className="border-border p-12 text-center bg-card">
          <FileSpreadsheet className="h-10 w-10 text-muted-foreground mx-auto mb-3 opacity-60" />
          <h3 className="text-base font-bold text-foreground">Report Not Found</h3>
          <p className="text-xs text-muted-foreground max-w-sm mx-auto mt-1">
            {error || 'This report may have been deleted or moved.'}
          </p>
          <Button asChild size="sm" className="mt-4 text-xs font-semibold">
            <Link href={backUrl}>{backLabel}</Link>
          </Button>
        </Card>
      </div>
    )
  }

  const clientName = report.client?.name || 'Unassigned Client'
  const downloadUrl = `/api/ads/reports/${report.id}/download`

  return (
    <div className="min-w-0 space-y-4">
      {/* ── Top Bar with Back and Publication Controls ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60 pb-4">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <Button variant="outline" size="sm" asChild className="text-xs h-8 gap-1.5">
            <Link href={backUrl}>
              <ArrowLeft className="h-3.5 w-3.5" /> {backLabel}
            </Link>
          </Button>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="max-w-xs truncate text-xs font-medium" title={report.file_name || report.report_name}>
              Source · {report.file_name || report.report_name}
            </span>
            {report.published_to_client ? (
              <Badge variant="outline" className="text-[10px] bg-emerald-500/10 text-emerald-600 border-emerald-500/30 gap-1 font-semibold">
                <CheckCircle2 className="h-3 w-3" /> Published in Client Portal
              </Badge>
            ) : (
              <Badge variant="outline" className="text-[10px] bg-muted text-muted-foreground border-border gap-1 font-semibold">
                <XCircle className="h-3 w-3" /> Draft (Admin Only)
              </Badge>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {canManage && (
            <Button
              variant={report.published_to_client ? 'outline' : 'default'}
              size="sm"
              onClick={handleTogglePublish}
              disabled={toggling}
              className="text-xs h-8 font-semibold gap-1.5"
            >
              {toggling ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : report.published_to_client ? (
                <>
                  <XCircle className="h-3.5 w-3.5 text-amber-500" /> Unpublish this source
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" /> Publish this source
                </>
              )}
            </Button>
          )}

        </div>
      </div>
      <AdsDashboard
        reportData={report.parsed_data}
        reportTitle={report.report_name}
        clientName={clientName}
        reportId={report.id}
        downloadUrl={downloadUrl}
      />
    </div>
  )
}

export default function PerformanceReportDetailPage() {
  const params = useParams<{ id: string }>()
  return (
    <Suspense
      fallback={
        <div className="p-16 text-center">
          <Loader2 className="h-8 w-8 animate-spin text-primary mx-auto mb-2" />
          <p className="text-xs text-muted-foreground font-medium">Loading report showcase...</p>
        </div>
      }
    >
      <PerformanceReportDetailContent id={params?.id} />
    </Suspense>
  )
}

