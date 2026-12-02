'use client'

import * as React from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip as RechartsTooltip } from 'recharts'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'

/* ── 1. Reference Stacked Bar Card (Hatched Tracks + Plum/Orchid Bars + Inline White Values) ── */
export interface StackedBarPoint {
  label: string
  primary: number
  secondary?: number
  displayValue?: string
  tooltipDetail?: string
}

interface StackedBarCardProps {
  title: string
  subtitle?: string
  primaryLabel?: string
  secondaryLabel?: string
  data: StackedBarPoint[]
  rightSlot?: React.ReactNode
  valueFormatter?: (v: number) => string
  heightClass?: string
  className?: string
}

export function StackedBarCard({
  title,
  subtitle,
  primaryLabel = 'Primary',
  secondaryLabel = 'Secondary',
  data,
  rightSlot,
  valueFormatter = (v) => String(v),
  heightClass = 'h-[210px]',
  className,
}: StackedBarCardProps) {
  const maxVal = React.useMemo(() => {
    const m = Math.max(...data.map((d) => (d.primary || 0) + (d.secondary || 0)), 1)
    return m
  }, [data])

  const yTicks = React.useMemo(() => {
    return [1, 0.75, 0.5, 0.25, 0].map((ratio) => valueFormatter(Math.round(maxVal * ratio)))
  }, [maxVal, valueFormatter])

  const hasSecondary = data.some((d) => (d.secondary || 0) > 0)

  return (
    <Card className={cn('border-border bg-card shadow-none rounded-xl', className)}>
      <CardHeader className="pb-2 px-5 pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="min-w-0">
          <CardTitle className="text-[14px] font-semibold tracking-[-0.01em] text-foreground">
            {title}
          </CardTitle>
          {subtitle && (
            <p className="text-[11px] text-muted-foreground mt-0.5 truncate tabular-nums-lining">
              {subtitle}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-[2px] bg-[#3A1A48] dark:bg-[#7A4499]" />
              {primaryLabel}
            </span>
            {hasSecondary && (
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-[2px] bg-orchid" />
                {secondaryLabel}
              </span>
            )}
          </div>
          {rightSlot}
        </div>
      </CardHeader>

      <CardContent className="px-5 pb-4 pt-2">
        <TooltipProvider delayDuration={100}>
          <div className="flex gap-3">
            {/* Y-axis reference labels */}
            <div className={cn('hidden sm:flex flex-col justify-between text-[10px] text-muted-foreground/70 tabular-nums-lining py-0.5 select-none shrink-0', heightClass)}>
              {yTicks.map((tick, idx) => (
                <span key={idx} className="leading-none">{tick}</span>
              ))}
            </div>

            {/* Bars + Grid */}
            <div className="flex-1 min-w-0 flex flex-col">
              <div className={cn('relative grid gap-2 sm:gap-3 items-end', heightClass)} style={{ gridTemplateColumns: `repeat(${Math.max(data.length, 1)}, minmax(0, 1fr))` }}>
                {/* Subtle horizontal grid hairlines */}
                <div className="absolute inset-0 flex flex-col justify-between pointer-events-none">
                  {yTicks.map((_, idx) => (
                    <div key={idx} className="border-b border-dashed border-border/60 w-full h-0" />
                  ))}
                </div>

                {data.map((point, idx) => {
                  const total = (point.primary || 0) + (point.secondary || 0)
                  const totalPct = total > 0 ? Math.max((total / maxVal) * 100, 14) : 0
                  const secondaryPct = total > 0 ? ((point.secondary || 0) / total) * 100 : 0
                  const primaryPct = 100 - secondaryPct

                  return (
                    <Tooltip key={`${point.label}-${idx}`}>
                      <TooltipTrigger asChild>
                        <div className="relative h-full flex flex-col justify-end group cursor-default z-10">
                          {/* Hatched full-height slot track */}
                          <div className="absolute inset-0 rounded-t-[8px] hatched-bar-track opacity-80 group-hover:opacity-100 transition-opacity" />

                          {/* Filled Stacked Bar */}
                          {total > 0 && (
                            <div
                              className="relative w-full rounded-t-[7px] overflow-hidden flex flex-col justify-end transition-all duration-300 shadow-xs"
                              style={{ height: `${Math.min(100, totalPct)}%` }}
                            >
                              {(point.secondary || 0) > 0 && (
                                <div
                                  className="w-full bg-orchid transition-all"
                                  style={{ height: `${secondaryPct}%` }}
                                />
                              )}
                              <div
                                className="w-full bg-[#3A1A48] dark:bg-[#6B338A] flex items-end px-2 py-1.5 min-h-[24px]"
                                style={{ height: `${primaryPct}%` }}
                              >
                                <span className="text-[10px] sm:text-[11px] font-medium text-white/95 tabular-nums-lining truncate leading-none">
                                  {point.displayValue || valueFormatter(total)}
                                </span>
                              </div>
                            </div>
                          )}
                        </div>
                      </TooltipTrigger>
                      <TooltipContent side="top" className="text-xs">
                        <p className="font-semibold">{point.label}</p>
                        <p className="text-muted-foreground tabular-nums-lining">
                          {primaryLabel}: {valueFormatter(point.primary)}
                        </p>
                        {(point.secondary || 0) > 0 && (
                          <p className="text-orchid tabular-nums-lining">
                            {secondaryLabel}: {valueFormatter(point.secondary || 0)}
                          </p>
                        )}
                        {point.tooltipDetail && (
                          <p className="text-[11px] text-muted-foreground mt-0.5">{point.tooltipDetail}</p>
                        )}
                      </TooltipContent>
                    </Tooltip>
                  )
                })}
              </div>

              {/* X-Axis Labels */}
              <div
                className="grid gap-2 sm:gap-3 pt-2"
                style={{ gridTemplateColumns: `repeat(${Math.max(data.length, 1)}, minmax(0, 1fr))` }}
              >
                {data.map((point, idx) => (
                  <span
                    key={`${point.label}-x-${idx}`}
                    className="text-center text-[11px] text-muted-foreground truncate tabular-nums-lining"
                  >
                    {point.label}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </TooltipProvider>
      </CardContent>
    </Card>
  )
}

/* ── 2. Reference Donut Distribution Card ── */
export interface DonutSlice {
  name: string
  value: number
  displayValue?: string
  color?: string
}

const DEFAULT_DONUT_COLORS = ['#9FE000', '#E03E36', '#4A4352', '#C843B8', '#3A1A48']

interface DonutDistributionCardProps {
  title: string
  centerValue: string
  centerLabel?: string
  slices: DonutSlice[]
  rightSlot?: React.ReactNode
  className?: string
}

export function DonutDistributionCard({
  title,
  centerValue,
  centerLabel = 'Total',
  slices,
  rightSlot,
  className,
}: DonutDistributionCardProps) {
  const totalValue = React.useMemo(
    () => slices.reduce((acc, s) => acc + (s.value > 0 ? s.value : 0), 0),
    [slices]
  )

  const chartSlices = React.useMemo(() => {
    const valid = slices.filter((s) => s.value > 0)
    if (valid.length === 0) {
      return [{ name: 'No Data', value: 1, color: '#ECE8F0', displayValue: '0' }]
    }
    return valid.map((s, idx) => ({
      ...s,
      color: s.color || DEFAULT_DONUT_COLORS[idx % DEFAULT_DONUT_COLORS.length],
    }))
  }, [slices])

  return (
    <Card className={cn('border-border bg-card shadow-none rounded-xl', className)}>
      <CardHeader className="pb-2 px-5 pt-4 flex flex-row items-center justify-between gap-2">
        <CardTitle className="text-[14px] font-semibold tracking-[-0.01em] text-foreground truncate">
          {title}
        </CardTitle>
        {rightSlot}
      </CardHeader>

      <CardContent className="px-5 pb-5 pt-1">
        <div className="flex flex-col 2xl:flex-row items-center gap-4">
          {/* Donut Ring */}
          <div className="relative h-[144px] w-[144px] shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={chartSlices}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={46}
                  outerRadius={66}
                  paddingAngle={chartSlices.length > 1 ? 2 : 0}
                  strokeWidth={0}
                >
                  {chartSlices.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <RechartsTooltip
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid hsl(var(--border))',
                    backgroundColor: 'hsl(var(--popover))',
                    color: 'hsl(var(--popover-foreground))',
                    fontSize: '12px',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none px-4 text-center">
              <span className="text-[16px] font-semibold text-foreground tabular-nums-lining leading-tight truncate max-w-full">
                {centerValue}
              </span>
              <span className="text-[10px] text-muted-foreground mt-0.5 truncate max-w-full">
                {centerLabel}
              </span>
            </div>
          </div>

          {/* Breakdown List */}
          <div className="flex-1 w-full min-w-0 space-y-2.5">
            {slices.slice(0, 4).map((slice, idx) => {
              const color = slice.color || DEFAULT_DONUT_COLORS[idx % DEFAULT_DONUT_COLORS.length]
              const pct = totalValue > 0 ? ((slice.value / totalValue) * 100).toFixed(1) : '0.0'
              return (
                <div key={`${slice.name}-${idx}`} className="flex items-center justify-between gap-3 min-w-0">
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <span
                      className="h-2.5 w-2.5 rounded-[3px] shrink-0"
                      style={{ backgroundColor: color }}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-[12px] font-medium text-foreground truncate leading-tight">
                        {slice.name}
                      </p>
                      <p className="text-[11px] text-muted-foreground tabular-nums-lining mt-0.5 truncate">
                        {slice.displayValue ?? slice.value}
                      </p>
                    </div>
                  </div>
                  <span className="text-[12px] font-semibold text-foreground tabular-nums-lining shrink-0">
                    {pct}%
                  </span>
                </div>
              )
            })}
            {slices.length === 0 && (
              <p className="text-xs text-muted-foreground">No breakdown data available.</p>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
