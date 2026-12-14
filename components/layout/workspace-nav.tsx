'use client'

import { Fragment, useEffect, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { ChevronDown, Ellipsis, PanelLeftClose, PanelLeftOpen, type LucideIcon } from 'lucide-react'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

export type Destination = {
  label: string
  icon: LucideIcon
  active: boolean
  badge?: number
  href?: string
  onSelect?: () => void
}

interface WorkspaceNavProps {
  name: string
  logo: string
  subtitle: string
  groups: { label: string; items: Destination[] }[]
  shortcuts: Destination[]
  footer: ReactNode
  extra?: ReactNode
  open: boolean
  onOpenChange: (open: boolean) => void
  storageKey: string
}

export function WorkspaceNav({ name, logo, subtitle, groups, shortcuts, footer, extra, open, onOpenChange, storageKey }: WorkspaceNavProps) {
  const [collapsed, setCollapsed] = useState(false)
  const [closed, setClosed] = useState<string[]>([])

  useEffect(() => {
    const tablet = window.matchMedia('(min-width: 768px)')
    const handleResize = () => { if (tablet.matches) onOpenChange(false) }
    tablet.addEventListener('change', handleResize)
    const saved = localStorage.getItem(storageKey)
    if (saved === 'true') queueMicrotask(() => setCollapsed(true))
    return () => tablet.removeEventListener('change', handleResize)
  }, [storageKey, onOpenChange])

  function destination(item: Destination, bottom = false) {
    const Icon = item.icon
    const props = {
      'aria-label': item.label,
      'aria-current': item.active ? 'page' as const : undefined,
      className: bottom ? undefined : cn('sidebar-item', item.active && 'active'),
      onClick: () => {
        item.onSelect?.()
        onOpenChange(false)
      },
    }
    const contents = (
      <>
        <Icon size={18} />
        <span className={bottom ? '' : 'nav-copy truncate'}>{item.label}</span>
        {!bottom && !!item.badge && <span className="nav-copy ml-auto rounded-full bg-muted px-2 text-[11px]">{item.badge}</span>}
      </>
    )
    const control = item.href
      ? <Link href={item.href} {...props}>{contents}</Link>
      : <button type="button" {...props}>{contents}</button>
    if (bottom) return <Fragment key={item.label}>{control}</Fragment>
    return (
      <Tooltip key={item.label}>
        <TooltipTrigger asChild>{control}</TooltipTrigger>
        <TooltipContent side="right" className={collapsed ? '' : 'xl:hidden'}>{item.label}</TooltipContent>
      </Tooltip>
    )
  }

  function panel(mobile: boolean) {
    const compact = !mobile && collapsed
    return (
      <aside className={cn('workspace-panel', !mobile && 'desktop-panel', compact && 'compact')}>
        <div className="flex min-h-[82px] items-center gap-2.5 border-b mx-1">
          <div className="grid size-9 shrink-0 place-items-center rounded-full bg-neutral-950 p-1.5">
            <img src={logo} alt={name} className="size-full object-contain" />
          </div>
          <div className="nav-copy min-w-0 flex-1">
            <p className="truncate text-base font-semibold leading-tight tracking-tight">{name}</p>
            <p className="truncate text-[11px] text-muted-foreground">{subtitle}</p>
          </div>
          {!mobile && (
            <button type="button" aria-label={compact ? 'Expand sidebar' : 'Collapse sidebar'}
              className="hidden rounded-lg p-1.5 text-muted-foreground hover:bg-muted xl:block"
              onClick={() => {
                localStorage.setItem(storageKey, String(!collapsed))
                setCollapsed(!collapsed)
              }}>
              {compact ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
            </button>
          )}
        </div>
        <nav aria-label="Workspace navigation" className="no-scrollbar flex-1 space-y-4 overflow-y-auto py-4">
          {groups.map(({ label, items }) => (
            <section key={label}>
              <button type="button" aria-expanded={!closed.includes(label)}
                className="nav-copy mb-1 flex w-full items-center justify-between px-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
                onClick={() => setClosed(prev => prev.includes(label) ? prev.filter(key => key !== label) : [...prev, label])}>
                {label}<ChevronDown size={13} className={cn(closed.includes(label) && '-rotate-90')} />
              </button>
              <div className={cn('space-y-0.5', closed.includes(label) && 'group-closed')}>
                {items.map(item => destination(item))}
              </div>
            </section>
          ))}
          {extra && <div className="nav-copy">{extra}</div>}
        </nav>
        <div className="border-t py-3">{footer}</div>
      </aside>
    )
  }

  return (
    <TooltipProvider delayDuration={300}>
      <div className="hidden h-full shrink-0 md:block">{panel(false)}</div>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent side="left" className="w-[min(86vw,288px)] p-0" aria-describedby={undefined}>
          <SheetTitle className="sr-only">Workspace menu</SheetTitle>
          {panel(true)}
        </SheetContent>
      </Sheet>
      <nav className="portal-mobile-nav order-last" aria-label="Quick navigation">
        {shortcuts.map(item => destination(item, true))}
        <button type="button" aria-expanded={open} aria-current={shortcuts.some(item => item.active) ? undefined : 'page'} onClick={() => onOpenChange(true)}>
          <Ellipsis size={18} />More
        </button>
      </nav>
    </TooltipProvider>
  )
}
