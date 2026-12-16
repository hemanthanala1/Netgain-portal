'use client'

import * as React from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from './badge'
import { AlertTriangle, CheckCircle2, Info, ArrowRight, ShieldCheck } from '@/components/ui/icons'
import Link from 'next/link'
import { formatCurrency } from '@/lib/utils'

interface HealthInsight {
  id: string
  type: 'success' | 'warning' | 'info' | 'danger'
  title: string
  description: string
  link: string
  linkText: string
}

interface BusinessHealthPanelProps {
  metrics: {
    revenueMtd: number
    overdueInvoicesCount: number
    overdueInvoicesVal: number
    delayedProjectsCount: number
    meetingsTodayCount: number
    pendingApprovalsCount: number
    pendingSignaturesCount: number
  }
}

export function BusinessHealthPanel({ metrics }: BusinessHealthPanelProps) {
  const insights = React.useMemo(() => {
    const list: HealthInsight[] = []

    if (metrics.revenueMtd > 200000) {
      list.push({
        id: 'rev-healthy',
        type: 'success',
        title: 'Strong Revenue Performance',
        description: `Revenue has crossed ${formatCurrency(metrics.revenueMtd)} MTD.`,
        link: '/finance',
        linkText: 'View Financials',
      })
    } else {
      list.push({
        id: 'rev-info',
        type: 'info',
        title: 'Revenue Run Rate',
        description: `Revenue sits at ${formatCurrency(metrics.revenueMtd)} MTD. Track open invoices for collection.`,
        link: '/documents/invoices',
        linkText: 'Track Invoices',
      })
    }

    if (metrics.overdueInvoicesCount > 0) {
      list.push({
        id: 'inv-overdue',
        type: 'danger',
        title: `${metrics.overdueInvoicesCount} Overdue Invoices`,
        description: `Payments totaling ${formatCurrency(metrics.overdueInvoicesVal)} are past due.`,
        link: '/documents/invoices',
        linkText: 'Collect Dues',
      })
    }

    if (metrics.delayedProjectsCount > 0) {
      list.push({
        id: 'proj-delayed',
        type: 'warning',
        title: `${metrics.delayedProjectsCount} Delayed Projects`,
        description: 'Deliverable milestones are behind target schedule.',
        link: '/projects',
        linkText: 'Audit Status',
      })
    }

    if (metrics.pendingApprovalsCount > 0) {
      list.push({
        id: 'approvals-pending',
        type: 'info',
        title: `${metrics.pendingApprovalsCount} Pending Approvals`,
        description: 'Documents awaiting internal manager sign-off.',
        link: '/documents/vault',
        linkText: 'Approve Docs',
      })
    }

    if (metrics.pendingSignaturesCount > 0) {
      list.push({
        id: 'signatures-pending',
        type: 'warning',
        title: `${metrics.pendingSignaturesCount} Pending Signatures`,
        description: 'Agreements waiting on client e-signature.',
        link: '/documents/agreements',
        linkText: 'Review Signatures',
      })
    }

    if (metrics.meetingsTodayCount > 0) {
      list.push({
        id: 'meetings-today',
        type: 'success',
        title: `${metrics.meetingsTodayCount} Meetings Today`,
        description: 'Scheduled sessions ready on your calendar.',
        link: '/meetings',
        linkText: 'Open Calendar',
      })
    }

    return list
  }, [metrics])

  const overallStatus = React.useMemo(() => {
    const dangerCount = insights.filter((i) => i.type === 'danger').length
    const warningCount = insights.filter((i) => i.type === 'warning').length

    if (dangerCount > 0) return { label: 'Action Required', color: 'bg-destructive/10 text-destructive border-destructive/25' }
    if (warningCount > 0) return { label: 'Needs Attention', color: 'bg-orchid-soft text-orchid border-orchid/25' }
    return { label: 'Healthy', color: 'bg-lime-brand/15 text-lime-text border-lime-brand/30' }
  }, [insights])

  return (
    <Card className="border-border bg-card shadow-none rounded-xl h-full flex flex-col justify-between">
      <CardHeader className="px-5 py-3.5 border-b border-border/70 flex flex-row items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <CardTitle className="text-[14px] font-semibold tracking-[-0.01em] text-foreground flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-primary shrink-0" />
            <span className="truncate">Operational Health</span>
          </CardTitle>
          <p className="text-[11px] text-muted-foreground truncate">Critical alerts and run-rate checks</p>
        </div>
        <Badge variant="outline" className={`text-[10.5px] font-semibold shrink-0 ${overallStatus.color}`}>
          {overallStatus.label}
        </Badge>
      </CardHeader>
      <CardContent className="p-4 flex-1 overflow-y-auto max-h-[380px] space-y-2.5">
        {insights.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 text-center text-muted-foreground">
            <CheckCircle2 className="h-8 w-8 text-lime-text/70 mb-2" />
            <p className="text-xs font-semibold">Everything looks operational</p>
            <p className="text-[11px] mt-1">No alerts require attention.</p>
          </div>
        ) : (
          insights.map((ins) => (
            <div
              key={ins.id}
              className="p-3 rounded-lg border border-border/80 bg-muted/35 hover:bg-muted/60 transition-colors flex items-start gap-3"
            >
              <div className="mt-0.5 shrink-0 h-6 w-6 rounded-md bg-card border border-border flex items-center justify-center">
                {ins.type === 'danger' && <AlertTriangle className="h-3.5 w-3.5 text-destructive" />}
                {ins.type === 'warning' && <AlertTriangle className="h-3.5 w-3.5 text-orchid" />}
                {ins.type === 'success' && <CheckCircle2 className="h-3.5 w-3.5 text-lime-text" />}
                {ins.type === 'info' && <Info className="h-3.5 w-3.5 text-primary dark:text-orchid" />}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-foreground">{ins.title}</p>
                <p className="text-[11px] text-muted-foreground leading-relaxed mt-0.5">{ins.description}</p>
                <div className="mt-2">
                  <Link href={ins.link} className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary dark:text-orchid hover:underline">
                    {ins.linkText}
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>
              </div>
            </div>
          ))
        )}
      </CardContent>
    </Card>
  )
}
