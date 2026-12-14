'use client'

import * as React from 'react'
import { HelpCircle } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'

export interface HeroKpiItem {
  id: string
  label: string
  value: string | number
  subtext?: string
  delta?: string
  deltaTone?: 'positive' | 'negative' | 'neutral'
  icon?: React.ReactNode
  tooltip?: string
  onClick?: () => void
}

interface HeroKpiStripProps {
  items: HeroKpiItem[]
  loading?: boolean
  className?: string
}

export function HeroKpiStrip({ items, loading = false, className }: HeroKpiStripProps) {
  if (loading) {
    return (
      <div
        className={cn(
          'grid grid-cols-2 gap-px rounded-2xl border bg-border overflow-hidden',
          'lg:grid-flow-col lg:auto-cols-fr lg:grid-cols-none',
          items.length % 2 === 1 && '[&>*:last-child]:col-span-2 lg:[&>*:last-child]:col-span-1',
          className
        )}
      >
        {Array.from({ length: items.length }).map((_, idx) => (
          <div key={idx} className="bg-card min-w-0 p-3 sm:px-5 sm:py-4 space-y-3 animate-pulse">
            <div className="flex items-center justify-between">
              <div className="h-3 w-24 rounded bg-muted" />
              <div className="h-7 w-7 rounded-lg bg-muted" />
            </div>
            <div className="h-7 w-28 rounded bg-muted" />
            <div className="h-3 w-32 rounded bg-muted" />
          </div>
        ))}
      </div>
    )
  }

  return (
    <TooltipProvider delayDuration={150}>
      <div
        className={cn(
          'grid grid-cols-2 gap-px rounded-2xl border bg-border overflow-hidden',
          'lg:grid-flow-col lg:auto-cols-fr lg:grid-cols-none',
          items.length % 2 === 1 && '[&>*:last-child]:col-span-2 lg:[&>*:last-child]:col-span-1',
          className
        )}
      >
        {items.map((item, idx) => {
          const isPositive = item.deltaTone === 'positive'
          const isNegative = item.deltaTone === 'negative'
          return (
            <div
              key={item.id || idx}
              onClick={item.onClick}
              role={item.onClick ? 'button' : undefined}
              tabIndex={item.onClick ? 0 : undefined}
              onKeyDown={
                item.onClick
                  ? (e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        item.onClick?.()
                      }
                    }
                  : undefined
              }
              className={cn(
                'bg-card min-w-0 p-3 sm:px-5 sm:py-4 flex flex-col justify-between gap-2 transition-colors',
                item.onClick && 'cursor-pointer hover:bg-muted'
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-[12px] font-medium text-muted-foreground">
                    {item.label}
                  </span>
                  {item.tooltip && (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="inline-flex text-muted-foreground hover:text-foreground cursor-help shrink-0">
                          <HelpCircle className="h-3.5 w-3.5" />
                        </span>
                      </TooltipTrigger>
                      <TooltipContent side="top" className="max-w-[220px] text-xs">
                        {item.tooltip}
                      </TooltipContent>
                    </Tooltip>
                  )}
                </div>
                {item.icon && (
                  <div className="h-7 w-7 rounded-full bg-muted hidden sm:flex items-center justify-center text-muted-foreground shrink-0">
                    {item.icon}
                  </div>
                )}
              </div>

              <div className="text-lg sm:text-2xl [overflow-wrap:anywhere] font-semibold tracking-tight text-foreground tabular-nums-lining leading-none">
                {item.value}
              </div>

              {(item.delta || item.subtext) && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium leading-tight">
                  {item.delta && (
                    <span
                      className={cn(
                        isPositive && 'text-lime-text',
                        isNegative && 'text-destructive',
                        !isPositive && !isNegative && 'text-muted-foreground'
                      )}
                    >
                      {item.delta}
                    </span>
                  )}
                  {item.subtext && (
                    <span className="text-muted-foreground">{item.subtext}</span>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </TooltipProvider>
  )
}
