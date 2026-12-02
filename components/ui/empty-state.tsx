'use client'

import * as React from 'react'
import { LucideIcon } from 'lucide-react'
import { Button } from './button'
import { Card } from './card'

interface EmptyStateProps {
  icon: LucideIcon
  title: string
  description: string
  action?: {
    label: string
    onClick: () => void
    icon?: LucideIcon
  }
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: EmptyStateProps) {
  return (
    <Card className="flex flex-col items-center justify-center text-center p-8 border-dashed bg-card/25 min-h-[280px] shadow-none w-full">
      <div className="p-4 rounded-full bg-primary/5 text-primary/70 mb-4 border border-primary/10">
        <Icon className="h-8 w-8" />
      </div>
      <h3 className="text-base font-semibold text-foreground">{title}</h3>
      <p className="text-xs text-muted-foreground mt-1 max-w-sm leading-relaxed">{description}</p>
      {action && (
        <Button
          variant="gold"
          size="sm"
          onClick={action.onClick}
          className="mt-5 gap-1.5"
        >
          {action.icon && <action.icon className="h-4 w-4" />}
          {action.label}
        </Button>
      )}
    </Card>
  )
}
