'use client'

import * as React from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { TrendingUp, TrendingDown, HelpCircle } from '@/components/ui/icons'
import { cn } from '@/lib/utils'

interface KPICardProps {
  title: string
  value: string | number
  trend?: 'up' | 'down' | 'neutral'
  change?: string | number
  status?: string
  comparison?: string
  tooltip?: string
  sparklineData?: number[]
  loading?: boolean
  onClick?: () => void
}

export function KPICard({
  title,
  value,
  trend = 'neutral',
  change,
  status,
  comparison,
  tooltip,
  sparklineData,
  loading = false,
  onClick
}: KPICardProps) {
  const gradId = React.useId()

  if (loading) {
    return (
      <Card className="border-border bg-card animate-pulse">
        <CardContent className="p-5 space-y-3">
          <div className="flex justify-between items-center">
            <div className="h-3 w-24 bg-muted rounded" />
            <div className="h-4 w-4 bg-muted rounded-full" />
          </div>
          <div className="h-7 w-28 bg-muted rounded" />
          <div className="flex items-center gap-2">
            <div className="h-4 w-12 bg-muted rounded" />
            <div className="h-3 w-20 bg-muted rounded" />
          </div>
        </CardContent>
      </Card>
    )
  }

  const renderSparkline = () => {
    if (!sparklineData || sparklineData.length < 2) return null

    const width = 96
    const height = 32
    const padding = 2

    const max = Math.max(...sparklineData)
    const min = Math.min(...sparklineData)
    const range = max - min === 0 ? 1 : max - min

    const points = sparklineData.map((val, index) => {
      const x = padding + (index / (sparklineData.length - 1)) * (width - padding * 2)
      const y = height - padding - ((val - min) / range) * (height - padding * 2)
      return `${x},${y}`
    })

    const pathData = `M ${points.join(' L ')}`
    const isUp = trend === 'up'
    const isDown = trend === 'down'
    const strokeColor = isUp ? '#078562' : isDown ? '#E03E36' : '#FA6528'

    const areaPoints = [
      `${padding},${height}`,
      ...points,
      `${width - padding},${height}`
    ]
    const areaPathData = `M ${areaPoints.join(' L ')} Z`

    return (
      <svg className="w-20 h-8 shrink-0 overflow-visible" viewBox={`0 0 ${width} ${height}`}>
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeColor} stopOpacity="0.18" />
            <stop offset="100%" stopColor={strokeColor} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={areaPathData} fill={`url(#${gradId})`} />
        <path d={pathData} fill="none" stroke={strokeColor} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    )
  }

  const isUp = trend === 'up'
  const isDown = trend === 'down'

  return (
    <Card
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onClick()
        }
      } : undefined}
      className={cn(
        'relative overflow-hidden border-border bg-card transition-colors duration-150',
        onClick && 'focus-ring cursor-pointer hover:border-orchid/40 group'
      )}
    >
      <CardContent className="p-4 sm:p-5">
        <div className="flex justify-between items-start gap-3">
          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground font-medium">
              <span className="leading-snug">{title}</span>
              {tooltip && (
                <div className="relative group/tooltip inline-block shrink-0">
                  <HelpCircle className="h-3.5 w-3.5 text-muted-foreground hover:text-foreground transition-colors cursor-help" />
                  <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 w-48 p-2 rounded-lg bg-popover border border-border text-[11px] text-popover-foreground leading-normal shadow-md font-normal opacity-0 pointer-events-none group-hover/tooltip:opacity-100 transition-opacity duration-150 z-50">
                    {tooltip}
                  </div>
                </div>
              )}
            </div>
            <p className="text-lg sm:text-2xl font-semibold tracking-tight text-foreground tabular-nums [overflow-wrap:anywhere]">
              {value}
            </p>
          </div>
          {renderSparkline()}
        </div>

        {(change !== undefined || comparison || status) && (
          <div className="mt-3.5 flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5">
              {change !== undefined && (
                <span className={cn(
                  'inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[11px] font-medium border',
                  isUp && 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20',
                  isDown && 'bg-destructive/10 text-destructive border-destructive/20',
                  !isUp && !isDown && 'bg-muted text-muted-foreground border-border'
                )}>
                  {isUp && <TrendingUp className="h-3 w-3" />}
                  {isDown && <TrendingDown className="h-3 w-3" />}
                  {change}
                </span>
              )}
              {comparison && (
                <span className="text-[11px] text-muted-foreground">{comparison}</span>
              )}
            </div>

            {status && (
              <span className={cn(
                'text-[10px] font-semibold px-2 py-0.5 rounded-md uppercase tracking-wide whitespace-nowrap border',
                status.toLowerCase().includes('need') || status.toLowerCase().includes('delayed') || status.toLowerCase().includes('overdue')
                  ? 'bg-destructive/10 text-destructive border-destructive/25'
                  : status.toLowerCase().includes('progress') || status.toLowerCase().includes('due')
                  ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/25'
                  : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25'
              )}>
                {status}
              </span>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
