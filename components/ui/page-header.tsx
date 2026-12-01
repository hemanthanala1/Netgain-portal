'use client'

import * as React from 'react'
import Link from 'next/link'
import { cn } from '@/lib/utils'
import { Button } from './button'

interface BreadcrumbItem {
  label: string
  href?: string
}

interface PageHeaderProps {
  title: string
  description?: string
  breadcrumbs?: BreadcrumbItem[]
  primaryAction?: {
    label: string
    onClick: () => void
    icon?: React.ComponentType<{ className?: string }>
    variant?: 'default' | 'destructive' | 'outline' | 'secondary' | 'ghost' | 'link' | 'gold'
    disabled?: boolean
  }
  secondaryActions?: React.ReactNode
  searchSlot?: React.ReactNode
  filterSlot?: React.ReactNode
  exportSlot?: React.ReactNode
}

export function PageHeader({
  title,
  description,
  breadcrumbs,
  primaryAction,
  secondaryActions,
  searchSlot,
  filterSlot,
  exportSlot,
}: PageHeaderProps) {
  return (
    <div className="space-y-4 mb-6">
      {breadcrumbs && breadcrumbs.length > 0 && (
        <nav className="flex items-center gap-1.5 text-xs text-muted-foreground font-medium" aria-label="Breadcrumb">
          {breadcrumbs.map((item, idx) => {
            const isLast = idx === breadcrumbs.length - 1
            return (
              <React.Fragment key={idx}>
                {item.href && !isLast ? (
                  <Link href={item.href} className="hover:text-foreground transition-colors">
                    {item.label}
                  </Link>
                ) : (
                  <span className={cn(isLast && 'text-foreground font-medium')}>{item.label}</span>
                )}
                {!isLast && <span className="text-muted-foreground/40">/</span>}
              </React.Fragment>
            )
          })}
        </nav>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground leading-tight">{title}</h1>
          {description && <p className="text-[13px] text-muted-foreground leading-relaxed">{description}</p>}
        </div>

        {(primaryAction || secondaryActions) && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {secondaryActions}
            {primaryAction && (
              <Button
                variant={primaryAction.variant || 'default'}
                size="default"
                onClick={primaryAction.onClick}
                disabled={primaryAction.disabled}
                className="h-9 px-4"
              >
                {primaryAction.icon && <primaryAction.icon className="h-4 w-4 shrink-0" />}
                {primaryAction.label}
              </Button>
            )}
          </div>
        )}
      </div>

      {(searchSlot || filterSlot || exportSlot) && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-border/70">
          <div className="flex flex-col sm:flex-row gap-2.5 flex-1">
            {searchSlot && <div className="w-full sm:max-w-sm">{searchSlot}</div>}
            {filterSlot && <div className="flex flex-wrap items-center gap-2">{filterSlot}</div>}
          </div>
          {exportSlot && <div className="shrink-0">{exportSlot}</div>}
        </div>
      )}
    </div>
  )
}
