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
          'hero-kpi-strip rounded-[14px] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 lg:divide-x divide-white/10 overflow-hidden',
          items.length > 4 && 'lg:grid-cols-5',
          className
        )}
      >
        {Array.from({ length: items.length }).map((_, idx) => (
          <div key={idx} className="px-5 py-4 space-y-3 animate-pulse">
            <div className="flex items-center justify-between">
              <div className="h-3 w-24 rounded bg-white/15" />
              <div className="h-7 w-7 rounded-lg bg-white/10" />
            </div>
            <div className="h-7 w-28 rounded bg-white/20" />
            <div className="h-3 w-32 rounded bg-white/10" />
          </div>
        ))}
      </div>
    )
  }

  return (
    <TooltipProvider delayDuration={150}>
      <div
        className={cn(
          'hero-kpi-strip rounded-[14px] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 lg:divide-x divide-white/10 overflow-hidden',
          items.length > 4 && 'lg:grid-cols-5',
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
                'px-5 py-4 flex flex-col justify-between gap-2.5 transition-colors',
                idx === 1 && 'sm:border-l sm:border-white/10 lg:border-l-0',
                idx >= 2 && 'sm:border-t sm:border-white/10 lg:border-t-0',
                idx === 3 && 'sm:border-l sm:border-white/10 lg:border-l-0',
                item.onClick && 'cursor-pointer hover:bg-white/[0.04]'
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-[12px] font-medium text-[#C5BBD1] truncate">
                    {item.label}
                  </span>
                  {item.tooltip && (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="inline-flex text-white/45 hover:text-white/80 cursor-help shrink-0">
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
                  <div className="h-7 w-7 rounded-lg bg-white/[0.09] border border-white/10 flex items-center justify-center text-white/80 shrink-0">
                    {item.icon}
                  </div>
                )}
              </div>

              <div className="text-[26px] sm:text-[28px] font-semibold tracking-[-0.025em] text-white tabular-nums-lining leading-none">
                {item.value}
              </div>

              {(item.delta || item.subtext) && (
                <div className="flex items-center gap-1.5 text-[11px] font-medium leading-tight">
                  {item.delta && (
                    <span
                      className={cn(
                        isPositive && 'text-[#A8EB12]',
                        isNegative && 'text-[#FF857D]',
                        !isPositive && !isNegative && 'text-[#A69BB4]'
                      )}
                    >
                      {item.delta}
                    </span>
                  )}
                  {item.subtext && (
                    <span className="text-[#9E92AC] truncate">{item.subtext}</span>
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
