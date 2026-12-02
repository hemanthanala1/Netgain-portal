'use client'

import * as React from 'react'
import { ChevronLeft, ChevronRight, Calendar as CalendarIcon, Lock } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'

/* ── 1. Reference Page Header ── */
interface ReferencePageHeaderProps {
  title: string
  icon?: React.ReactNode
  actions?: React.ReactNode
  subtitle?: string
  className?: string
}

export function ReferencePageHeader({
  title,
  icon,
  actions,
  subtitle,
  className,
}: ReferencePageHeaderProps) {
  return (
    <div className={cn('flex flex-col sm:flex-row sm:items-center justify-between gap-3', className)}>
      <div className="min-w-0">
        <div className="flex items-center gap-2.5">
          {icon && (
            <span className="text-foreground/85 shrink-0 flex items-center justify-center">
              {icon}
            </span>
          )}
          <h1 className="text-[20px] sm:text-[22px] font-semibold tracking-[-0.02em] text-foreground truncate leading-tight">
            {title}
          </h1>
        </div>
        {subtitle && (
          <p className="text-xs text-muted-foreground mt-0.5 truncate">{subtitle}</p>
        )}
      </div>

      {actions && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {actions}
        </div>
      )}
    </div>
  )
}

/* ── 2. Underline Tab Strip ── */
export interface UnderlineTabItem {
  id: string
  label: string
  icon?: React.ReactNode
  count?: number | string
  locked?: boolean
}

interface UnderlineTabsProps {
  tabs: UnderlineTabItem[]
  activeTab: string
  onChange: (id: string) => void
  className?: string
}

export function UnderlineTabs({ tabs, activeTab, onChange, className }: UnderlineTabsProps) {
  return (
    <div
      role="tablist"
      className={cn(
        'flex items-center gap-5 border-b border-border overflow-x-auto no-scrollbar',
        className
      )}
    >
      {tabs.map((tab) => {
        const isActive = tab.id === activeTab
        return (
          <Button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            variant="ghost"
            onClick={() => onChange(tab.id)}
            className={cn(
              'relative h-10 px-0.5 rounded-none bg-transparent hover:bg-transparent text-[13px] font-medium whitespace-nowrap shrink-0 flex items-center gap-2 transition-colors',
              isActive
                ? 'text-foreground font-semibold'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {tab.icon && (
              <span className={cn('shrink-0', isActive ? 'text-foreground' : 'text-muted-foreground')}>
                {tab.icon}
              </span>
            )}
            <span>{tab.label}</span>
            {tab.locked && <Lock className="h-3 w-3 text-muted-foreground/70" />}
            {tab.count !== undefined && (
              <Badge
                variant="secondary"
                className="h-4 min-w-[18px] px-1.5 rounded-md text-[10px] font-semibold bg-muted text-muted-foreground border-0"
              >
                {tab.count}
              </Badge>
            )}
            {isActive && (
              <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-primary rounded-full" />
            )}
          </Button>
        )
      })}
    </div>
  )
}

/* ── 3. Segmented Date + Filter Chip Ribbon ── */
interface FilterRibbonProps {
  dateLabel?: string
  periodTag?: string
  onPrevDate?: () => void
  onNextDate?: () => void
  onDateClick?: () => void
  filters?: React.ReactNode
  compareLabel?: string
  compareChecked?: boolean
  onCompareChange?: (checked: boolean) => void
  rightSlot?: React.ReactNode
  className?: string
}

export function FilterRibbon({
  dateLabel,
  periodTag,
  onPrevDate,
  onNextDate,
  onDateClick,
  filters,
  compareLabel,
  compareChecked,
  onCompareChange,
  rightSlot,
  className,
}: FilterRibbonProps) {
  return (
    <div className={cn('flex flex-wrap items-center justify-between gap-2.5', className)}>
      <div className="flex flex-wrap items-center gap-2 min-w-0">
        {dateLabel && (
          <div className="inline-flex items-center h-8 rounded-lg border border-border bg-card overflow-hidden shrink-0">
            {onPrevDate && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Previous period"
                onClick={onPrevDate}
                className="h-8 w-7 rounded-none border-r border-border text-muted-foreground hover:text-foreground"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              onClick={onDateClick}
              className="h-8 px-2.5 rounded-none text-xs font-medium text-foreground hover:bg-muted/60 gap-1.5"
            >
              <CalendarIcon className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="tabular-nums-lining">{dateLabel}</span>
              {periodTag && (
                <Badge
                  variant="secondary"
                  className="ml-0.5 px-1.5 py-0 h-4 text-[10px] font-semibold rounded bg-orchid-soft text-orchid border-0"
                >
                  {periodTag}
                </Badge>
              )}
            </Button>
            {onNextDate && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Next period"
                onClick={onNextDate}
                className="h-8 w-7 rounded-none border-l border-border text-muted-foreground hover:text-foreground"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
        )}

        {filters}
      </div>

      {(onCompareChange || rightSlot) && (
        <div className="flex items-center gap-3 shrink-0">
          {onCompareChange && compareLabel && (
            <div className="flex items-center gap-2">
              <Switch
                id="compare-period-toggle"
                checked={!!compareChecked}
                onCheckedChange={onCompareChange}
                className="data-[state=checked]:bg-orchid"
              />
              <Label
                htmlFor="compare-period-toggle"
                className="text-xs font-medium text-foreground cursor-pointer select-none"
              >
                {compareLabel}
              </Label>
            </div>
          )}
          {rightSlot}
        </div>
      )}
    </div>
  )
}
