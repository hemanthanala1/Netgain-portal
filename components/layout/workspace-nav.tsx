'use client'

import { Fragment, useEffect, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { ChevronDown, PanelLeftClose, PanelLeftOpen, type PortalIcon } from '@/components/ui/icons'
import { Illustration, type Artwork } from '@/components/ui/illustration'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

export type Destination = {
  label: string
  icon: PortalIcon | Artwork
  active: boolean
  badge?: number
  href?: string
  onSelect?: () => void
}

// Keep secondary routes out of the initial network queue.
function NavigationLink({ primary, ...props }: React.ComponentProps<typeof Link> & { primary: boolean }) {
  const [intent, setIntent] = useState(false)
  return <Link {...props} prefetch={primary || intent ? null : false}
    onMouseEnter={e => { setIntent(true); props.onMouseEnter?.(e) }}
    onFocus={e => { setIntent(true); props.onFocus?.(e) }} />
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
        {typeof Icon === 'string'
          ? <Illustration kind={Icon} className={bottom ? 'size-6' : 'size-[22px]'} />
          : <Icon size={bottom ? 20 : 18} />}
        {bottom && item.label === 'Documents' ? (
          <>
            <span className="min-[360px]:hidden">Docs</span>
            <span className="max-[359px]:hidden">Documents</span>
          </>
        ) : <span className={bottom ? 'max-w-full truncate' : 'nav-copy truncate'}>{item.label}</span>}
        {!bottom && !!item.badge && <span className="nav-copy ml-auto rounded-full bg-muted px-2 text-[11px]">{item.badge}</span>}
      </>
    )
    const control = item.href
      ? <NavigationLink primary={bottom || shortcuts.some(shortcut => shortcut.href === item.href)} href={item.href} {...props}>{contents}</NavigationLink>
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
        <div className={cn('mx-1 flex min-h-[68px] shrink-0 items-center gap-2.5 border-b', mobile && 'pr-9')}>
          <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-neutral-950 p-1.5">
            <img src={logo} alt={name} className="size-full object-contain" />
          </div>
          <div className="nav-copy min-w-0 flex-1">
            <p className="truncate text-base font-semibold leading-tight tracking-tight">{name}</p>
            <p className="truncate text-[11px] text-muted-foreground">{subtitle}</p>
          </div>
          {!mobile && (
            <button type="button" aria-label={compact ? 'Expand sidebar' : 'Collapse sidebar'}
              title={compact ? 'Expand sidebar' : 'Collapse sidebar'} aria-expanded={!compact}
              className="panel-toggle hidden xl:flex"
              onClick={() => {
                localStorage.setItem(storageKey, String(!collapsed))
                setCollapsed(!collapsed)
              }}>
              {compact ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
            </button>
          )}
          {!mobile && (
            <button type="button" aria-label="Expand navigation" title="Expand navigation" aria-expanded={open}
              onClick={() => onOpenChange(true)} className="panel-toggle flex xl:hidden">
              <PanelLeftOpen size={17} />
            </button>
          )}
        </div>
        <nav aria-label="Workspace navigation" className="no-scrollbar min-h-0 flex-1 space-y-3 overflow-y-auto py-3">
          {groups.map(({ label, items }, index) => (
            <section key={label}>
              <button type="button" aria-expanded={!closed.includes(label)}
                aria-controls={`${storageKey}-${mobile ? 'drawer' : 'panel'}-${index}`}
                className="nav-copy mb-1 flex min-h-9 w-full items-center justify-between rounded-xl px-3 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                onClick={() => setClosed(prev => prev.includes(label) ? prev.filter(key => key !== label) : [...prev, label])}>
                {label}<ChevronDown size={16} className={cn('transition-transform', closed.includes(label) && '-rotate-90')} />
              </button>
              <div id={`${storageKey}-${mobile ? 'drawer' : 'panel'}-${index}`}
                className={cn('group-rows', closed.includes(label) && 'group-closed')}>
                <div className="min-h-0 space-y-0.5 overflow-hidden">{items.map(item => destination(item))}</div>
              </div>
            </section>
          ))}
          {extra && <div className="nav-copy">{extra}</div>}
        </nav>
        <div className="shrink-0 border-t py-3">{footer}</div>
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
          <Illustration kind="more" className="size-6" />More
        </button>
      </nav>
    </TooltipProvider>
  )
}
