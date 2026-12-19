'use client'

import * as React from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Sparkles, AlertTriangle, CheckCircle } from '@/components/ui/icons'
import { formatCurrency } from '@/lib/utils'

interface FounderIntelligenceProps {
  metrics: {
    revenueMtd: number
    revenueYtd: number
    outstandingPayments: number
    pipelineVal: number
    projectsDelayed: number
    pendingApprovals: number
    pendingSignatures: number
    invoicesOverdue: number
  }
}

export function FounderIntelligence({ metrics }: FounderIntelligenceProps) {
  const scoreDeductions =
    metrics.projectsDelayed * 5 +
    (metrics.invoicesOverdue > 0 ? 8 : 0) +
    metrics.pendingApprovals * 2 +
    metrics.pendingSignatures * 2

  const healthScore = Math.max(60, 100 - scoreDeductions)

  let healthLabel = 'Excellent'
  let ringStroke = '#10B981'
  let badgeClass = 'bg-lime-brand/15 text-lime-text border-lime-brand/30'
  if (healthScore < 80) {
    healthLabel = 'Needs Attention'
    ringStroke = '#E03E36'
    badgeClass = 'bg-destructive/10 text-destructive border-destructive/25'
  } else if (healthScore < 95) {
    healthLabel = 'Good'
    ringStroke = '#FA6528'
    badgeClass = 'bg-orchid-soft text-orchid border-orchid/25'
  }

  const insights = React.useMemo(() => {
    const list: { text: string; type: 'info' | 'warning' | 'success' }[] = []

    list.push({
      text: `Paid invoices total ${formatCurrency(metrics.revenueMtd)} MTD (${formatCurrency(metrics.revenueYtd)} YTD).`,
      type: metrics.revenueYtd > 0 ? 'success' : 'info',
    })

    if (metrics.projectsDelayed > 0) {
      list.push({
        text: `${metrics.projectsDelayed} active project${metrics.projectsDelayed > 1 ? 's are' : ' is'} flagged as delayed and need PM review.`,
        type: 'warning',
      })
    } else {
      list.push({
        text: 'All active client deliverables are currently on schedule.',
        type: 'success',
      })
    }

    if (metrics.invoicesOverdue > 0) {
      list.push({
        text: `Overdue invoice receivables total ${formatCurrency(metrics.invoicesOverdue)}.`,
        type: 'warning',
      })
    }

    if (metrics.pipelineVal > 0) {
      list.push({
        text: `Active quotation pipeline holds ${formatCurrency(metrics.pipelineVal)} in open proposals.`,
        type: 'info',
      })
    }

    if (metrics.pendingApprovals > 0 || metrics.pendingSignatures > 0) {
      list.push({
        text: `${metrics.pendingApprovals + metrics.pendingSignatures} pending approval or signature item(s) awaiting action.`,
        type: 'info',
      })
    }

    return list
  }, [metrics])

  const radius = 52
  const circumference = 2 * Math.PI * radius
  const strokeDashoffset = circumference - (healthScore / 100) * circumference

  return (
    <Card className="border-border bg-card shadow-none rounded-xl overflow-hidden">
      <CardHeader className="px-5 py-3.5 border-b border-border/70 flex flex-row items-center justify-between gap-3">
        <CardTitle className="text-[14px] font-semibold flex items-center gap-2 text-foreground tracking-[-0.01em]">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-orchid-soft text-orchid">
            <Sparkles className="h-3.5 w-3.5" />
          </span>
          Founder Business Intelligence
        </CardTitle>
        <Badge variant="outline" className={`text-[11px] font-medium ${badgeClass}`}>
          {healthLabel}
        </Badge>
      </CardHeader>
      <CardContent className="p-5">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
          {/* Properly sized Radial Gauge */}
          <div className="md:col-span-3 flex flex-col items-center justify-center md:border-r border-border md:pr-6">
            <div className="relative h-32 w-32 flex items-center justify-center">
              <svg className="absolute h-full w-full -rotate-90" viewBox="0 0 128 128">
                <circle
                  cx="64"
                  cy="64"
                  r={radius}
                  className="stroke-muted fill-none"
                  strokeWidth="8"
                />
                <circle
                  cx="64"
                  cy="64"
                  r={radius}
                  stroke={ringStroke}
                  className="fill-none transition-all duration-500"
                  strokeWidth="8"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeDashoffset}
                  strokeLinecap="round"
                />
              </svg>
              <div className="text-center z-10 flex flex-col items-center justify-center px-3">
                <p className="text-[28px] font-semibold text-foreground leading-none tabular-nums-lining">
                  {healthScore}
                </p>
                <p className="text-[9px] uppercase tracking-[0.08em] text-muted-foreground font-semibold mt-1">
                  Score
                </p>
              </div>
            </div>
          </div>

          {/* Quick Action Insights */}
          <div className="md:col-span-9 space-y-2.5 min-w-0">
            <p className="text-[10.5px] uppercase tracking-[0.06em] font-semibold text-muted-foreground">
              Executive Insights
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {insights.map((item, idx) => (
                <div
                  key={idx}
                  className="flex items-start gap-2.5 text-xs p-3 rounded-lg bg-muted/45 border border-border/80"
                >
                  {item.type === 'success' && (
                    <CheckCircle className="h-4 w-4 text-lime-text mt-0.5 shrink-0" />
                  )}
                  {item.type === 'warning' && (
                    <AlertTriangle className="h-4 w-4 text-destructive mt-0.5 shrink-0" />
                  )}
                  {item.type === 'info' && (
                    <Sparkles className="h-4 w-4 text-orchid mt-0.5 shrink-0" />
                  )}
                  <span className="text-foreground/90 leading-relaxed">{item.text}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
