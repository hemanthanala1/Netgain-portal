'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { cn, getInitials } from '@/lib/utils'
import { useUser } from '@/components/user-provider'
import { usePermissions } from '@/hooks/use-permissions'
import {
  LayoutDashboard, Users, Briefcase, FileText, Receipt, ClipboardList, HandshakeIcon,
  FolderOpen, Cpu, TrendingUp, MessageSquare, UserCog, Settings, PanelLeftClose,
  PanelLeftOpen, Zap, FileCode2, X, DollarSign, Calendar, Sparkles, BookOpen,
  Brain, LifeBuoy, PieChart, Plus, ChevronDown, Home, BarChart3, Layers
} from 'lucide-react'
import { useState, useEffect } from 'react'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

const navGroups = [
  {
    id: 'workspace',
    label: 'Workspace',
    railIcon: Home,
    defaultHref: '/dashboard',
    items: [
      { href: '/dashboard', icon: LayoutDashboard, label: 'Overview' },
      { href: '/reports', icon: PieChart, label: 'Enterprise Reports', permission: 'ads' },
      { href: '/support', icon: LifeBuoy, label: 'Approvals & Support', permission: 'support' },
    ],
  },
  {
    id: 'business',
    label: 'Business',
    railIcon: Briefcase,
    defaultHref: '/crm',
    items: [
      { href: '/crm', icon: Users, label: 'CRM & Clients', permission: 'crm' },
      { href: '/services', icon: Layers, label: 'Services Library', permission: 'services' },
      { href: '/documents/quotations', icon: FileText, label: 'Quotations', permission: 'documents' },
      { href: '/documents/invoices', icon: Receipt, label: 'Invoices', permission: 'documents' },
      { href: '/documents/sow', icon: ClipboardList, label: 'Scope of Work', permission: 'documents' },
      { href: '/documents/agreements', icon: HandshakeIcon, label: 'Agreements', permission: 'documents' },
      { href: '/documents/vault', icon: FolderOpen, label: 'Documents Vault', permission: 'documents' },
      { href: '/finance', icon: DollarSign, label: 'Finance', permission: 'finance' },
    ],
  },
  {
    id: 'operations',
    label: 'Operations',
    railIcon: Calendar,
    defaultHref: '/projects',
    items: [
      { href: '/projects', icon: Briefcase, label: 'Project Workspace', permission: 'projects' },
      { href: '/meetings', icon: Calendar, label: 'Meetings', permission: 'meetings' },
      { href: '/communications', icon: MessageSquare, label: 'Communications', permission: 'communications' },
    ],
  },
  {
    id: 'ai-studio',
    label: 'AI Studio',
    railIcon: Zap,
    defaultHref: '/ai-hub',
    items: [
      { href: '/ai-hub', icon: Zap, label: 'AI Hub Dashboard', permission: 'ai_hub' },
      { href: '/ai-hub/skills', icon: Sparkles, label: 'Skills Library', permission: 'ai_skills' },
      { href: '/ai-hub/prompts', icon: BookOpen, label: 'Prompt Library', permission: 'ai_prompts' },
      { href: '/ai-hub/knowledge', icon: FolderOpen, label: 'Knowledge Base', permission: 'ai_knowledge' },
      { href: '/ai-hub/providers', icon: Cpu, label: 'AI Providers', permission: 'ai_providers' },
      { href: '/campaign-strategy', icon: TrendingUp, label: 'Campaign Strategy', permission: 'campaign_strategy' },
      { href: '/prd', icon: FileCode2, label: 'Development Blueprint', permission: 'prd' },
      { href: '/marketing', icon: Brain, label: 'Marketing Intelligence', permission: 'marketing' },
    ],
  },
  {
    id: 'administration',
    label: 'Administration',
    railIcon: BarChart3,
    defaultHref: '/team',
    items: [
      { href: '/team', icon: UserCog, label: 'Team Management', permission: 'team' },
      { href: '/settings', icon: Settings, label: 'Settings', permission: 'settings' },
    ],
  },
]

const QUICK_RECORD_LINKS = [
  { label: 'New Client / Lead', href: '/crm?autoOpen=true', permission: 'crm' },
  { label: 'New Quotation', href: '/documents/quotations?autoOpen=true', permission: 'documents' },
  { label: 'New Invoice', href: '/documents/invoices?autoOpen=true', permission: 'documents' },
  { label: 'New Project', href: '/projects?autoOpen=true', permission: 'projects' },
  { label: 'Schedule Meeting', href: '/meetings?autoOpen=true', permission: 'meetings' },
]

export function Sidebar({ onMobileCloseAction: onMobileClose }: { onMobileCloseAction?: () => void }) {
  const pathname = usePathname()
  const router = useRouter()
  const [drawerCollapsed, setDrawerCollapsed] = useState(false)
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({})
  const { user } = useUser()
  const { hasPermission } = usePermissions()
  const showDrawer = !drawerCollapsed || !!onMobileClose
  const visibleNavGroups = navGroups
    .map(group => {
      const items = group.items.filter(item => !item.permission || hasPermission(item.permission, 'read'))
      return { ...group, items, defaultHref: items[0]?.href || group.defaultHref }
    })
    .filter(group => group.items.length > 0)
  const visibleQuickLinks = QUICK_RECORD_LINKS.filter(item => hasPermission(item.permission, 'create'))

  const [companyName, setCompanyName] = useState('Netgain Studio')
  const [companyLogo, setCompanyLogo] = useState('/logo.png')

  useEffect(() => {
    const saved = localStorage.getItem('nbos-sidebar-collapsed')
    if (saved === 'true' && !onMobileClose) {
      setDrawerCollapsed(true)
    }
  }, [onMobileClose])

  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const { fetchSharedSettings } = await import('@/lib/download-helper')
        const data = await fetchSharedSettings()
        if (data?.company?.name) setCompanyName(data.company.name)
        if (data?.company?.logo) setCompanyLogo(data.company.logo)
      } catch {}
    }
    fetchSettings()

    const handleUpdate = (e: any) => {
      if (e.detail?.name) setCompanyName(e.detail.name)
      if (e.detail?.logo !== undefined) setCompanyLogo(e.detail.logo || '/logo.png')
    }

    window.addEventListener('company-settings-updated', handleUpdate)
    return () => window.removeEventListener('company-settings-updated', handleUpdate)
  }, [])

  const toggleDrawer = () => {
    const next = !drawerCollapsed
    setDrawerCollapsed(next)
    localStorage.setItem('nbos-sidebar-collapsed', String(next))
  }

  const toggleGroup = (id: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  const activeGroupId =
    visibleNavGroups.find((g) =>
      g.items.some((item) =>
        item.href === '/ai-hub'
          ? pathname === '/ai-hub'
          : pathname === item.href || pathname.startsWith(item.href + '/')
      )
    )?.id || 'workspace'

  return (
    <TooltipProvider delayDuration={150}>
      <div className="flex h-full shrink-0 select-none">
        {/* ── Rail 1: Narrow Primary Utility Bar (Desktop & Tablet md+) ── */}
        {!onMobileClose && (
          <div className="hidden md:flex w-[52px] h-full flex-col items-center justify-between py-3 bg-[hsl(var(--sidebar-rail))] border-r border-[hsl(var(--sidebar-border))] shrink-0">
            <div className="flex flex-col items-center gap-2.5">
              {/* Brand Plum Square */}
              <Tooltip>
                <TooltipTrigger asChild>
                  <Link
                    href="/dashboard"
                    className="h-9 w-9 rounded-xl bg-[#2C1338] text-white flex items-center justify-center shadow-xs hover:bg-[#3D1B4D] transition-colors overflow-hidden p-1.5"
                    aria-label="Netgain Studio Home"
                  >
                    <img
                      src={companyLogo}
                      alt={companyName}
                      className="h-full w-full object-contain rounded-sm brightness-110"
                    />
                  </Link>
                </TooltipTrigger>
                <TooltipContent side="right">{companyName}</TooltipContent>
              </Tooltip>

              {/* User Avatar */}
              <Tooltip>
                <TooltipTrigger asChild>
                  <Link href="/profile" className="relative group">
                    <Avatar className="h-8 w-8 ring-1 ring-border group-hover:ring-primary/40 transition-all">
                      {user?.avatar_url && <AvatarImage src={user.avatar_url} />}
                      <AvatarFallback className="bg-orchid-soft text-primary text-[11px] font-semibold">
                        {user ? getInitials(user.name) : 'U'}
                      </AvatarFallback>
                    </Avatar>
                    <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-[#9FE000] ring-2 ring-[hsl(var(--sidebar-rail))]" />
                  </Link>
                </TooltipTrigger>
                <TooltipContent side="right">
                  {user?.name || 'My Profile'} · {user?.role || 'Staff'}
                </TooltipContent>
              </Tooltip>

              <div className="w-5 h-px bg-border/80 my-0.5" />

              {/* Module Quick-Switch Icons */}
              <div className="flex flex-col items-center gap-1.5">
                {visibleNavGroups.map((group) => {
                  const RailIcon = group.railIcon
                  const isActive = activeGroupId === group.id
                  return (
                    <Tooltip key={group.id}>
                      <TooltipTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => {
                            if (drawerCollapsed) {
                              setDrawerCollapsed(false)
                              localStorage.setItem('nbos-sidebar-collapsed', 'false')
                            }
                            router.push(group.defaultHref)
                          }}
                          aria-label={group.label}
                          className={cn(
                            'h-9 w-9 rounded-xl transition-colors',
                            isActive
                              ? 'bg-orchid-soft text-primary dark:bg-orchid/20 dark:text-foreground font-semibold'
                              : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                          )}
                        >
                          <RailIcon className="h-[18px] w-[18px]" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent side="right">{group.label}</TooltipContent>
                    </Tooltip>
                  )
                })}
              </div>
            </div>

            {/* Bottom Utility Rail Icons */}
            <div className="flex flex-col items-center gap-1.5">
              {hasPermission('support', 'read') && <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => router.push('/support')}
                    aria-label="Support"
                    className="h-8 w-8 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted"
                  >
                    <LifeBuoy className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="right">Support</TooltipContent>
              </Tooltip>}

              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={toggleDrawer}
                    aria-label={drawerCollapsed ? 'Expand menu panel' : 'Collapse menu panel'}
                    className="h-8 w-8 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted"
                  >
                    {drawerCollapsed ? (
                      <PanelLeftOpen className="h-4 w-4" />
                    ) : (
                      <PanelLeftClose className="h-4 w-4" />
                    )}
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="right">
                  {drawerCollapsed ? 'Show sidebar menu' : 'Hide sidebar menu'}
                </TooltipContent>
              </Tooltip>

              {hasPermission('settings', 'read') && <Tooltip>
                <TooltipTrigger asChild>
                  <Link
                    href="/settings"
                    aria-label="Workspace Settings"
                    className="mt-1 h-9 w-9 rounded-xl bg-[#2C1338] text-white hover:bg-[#3D1B4D] flex items-center justify-center transition-colors shadow-xs"
                  >
                    <Settings className="h-4 w-4" />
                  </Link>
                </TooltipTrigger>
                <TooltipContent side="right">Settings</TooltipContent>
              </Tooltip>}
            </div>
          </div>
        )}

        {/* ── Rail 2: Secondary Workspace Context Drawer ── */}
        {showDrawer && (
          <aside
            className={cn(
              'relative flex h-full flex-col bg-[hsl(var(--sidebar-bg))] border-r border-[hsl(var(--sidebar-border))] shrink-0 transition-all duration-200',
              onMobileClose ? 'w-[252px]' : 'w-[228px]'
            )}
          >
            {/* Workspace Header */}
            <div className="flex h-14 items-center justify-between px-3.5 border-b border-[hsl(var(--sidebar-border))] shrink-0">
              <Link
                href="/dashboard"
                onClick={onMobileClose}
                className="flex items-center gap-2.5 min-w-0 flex-1"
              >
                <div className="h-7 w-7 rounded-lg bg-[#2C1338] text-white flex items-center justify-center shrink-0 p-1">
                  <img
                    src={companyLogo}
                    alt={companyName}
                    className="h-full w-full object-contain brightness-110"
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-foreground truncate leading-tight">
                    {companyName}
                  </p>
                  <p className="text-[10.5px] text-muted-foreground truncate leading-tight mt-0.5">
                    Business OS · {user?.role || 'Team'}
                  </p>
                </div>
              </Link>

              {onMobileClose && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={onMobileClose}
                  aria-label="Close navigation menu"
                  className="md:hidden h-8 w-8 text-muted-foreground hover:text-foreground hover:bg-muted shrink-0"
                >
                  <X className="h-4 w-4" />
                </Button>
              )}
            </div>

            {/* Quick Create CTA Button (Matching Reference "+ New ... [N]") */}
            {visibleQuickLinks.length > 0 && <div className="px-3 pt-3 pb-1.5 shrink-0">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full h-8 justify-between px-2.5 rounded-lg border-border bg-card hover:bg-muted/70 text-xs font-medium text-foreground shadow-none"
                  >
                    <span className="flex items-center gap-1.5">
                      <Plus className="h-3.5 w-3.5 text-muted-foreground" />
                      <span>New record</span>
                    </span>
                    <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-muted text-muted-foreground border border-border/80 leading-none">
                      N
                    </kbd>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-48">
                  <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">
                    Quick Create
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {visibleQuickLinks.map((item) => (
                    <DropdownMenuItem key={item.href} asChild className="text-xs cursor-pointer">
                      <Link href={item.href} onClick={onMobileClose}>
                        {item.label}
                      </Link>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>}

            {/* Navigation Groups */}
            <ScrollArea className="flex-1">
              <nav className="py-2 px-2.5 space-y-3" aria-label="Workspace navigation">
                {visibleNavGroups.map((group, groupIdx) => {
                  const isGroupCollapsed = !!collapsedGroups[group.id]
                  const showHeader = group.id !== 'workspace'
                  return (
                    <Collapsible
                      key={group.id}
                      open={!isGroupCollapsed}
                      onOpenChange={() => toggleGroup(group.id)}
                      className={cn(groupIdx > 0 && 'pt-2 border-t border-border/60')}
                    >
                      {showHeader && (
                        <CollapsibleTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="flex items-center justify-between w-full h-6 px-2 mb-0.5 text-[10px] font-semibold uppercase tracking-[0.07em] text-muted-foreground/80 hover:text-foreground hover:bg-transparent"
                          >
                            <span>{group.label}</span>
                            <ChevronDown
                              className={cn(
                                'h-3 w-3 transition-transform duration-150',
                                isGroupCollapsed && '-rotate-90'
                              )}
                            />
                          </Button>
                        </CollapsibleTrigger>
                      )}

                      <CollapsibleContent className="space-y-0.5">
                        {group.items.map((item) => {
                          const isActive =
                            item.href === '/ai-hub'
                              ? pathname === '/ai-hub'
                              : pathname === item.href || pathname.startsWith(item.href + '/')
                          return (
                            <Link key={item.href} href={item.href} onClick={onMobileClose}>
                              <div className={cn('sidebar-item', isActive && 'active')}>
                                <item.icon className="h-[15px] w-[15px] shrink-0" />
                                <span className="truncate flex-1">{item.label}</span>
                              </div>
                            </Link>
                          )
                        })}
                      </CollapsibleContent>
                    </Collapsible>
                  )
                })}
              </nav>
            </ScrollArea>

            {/* Bottom Pinned Status Card (Matches Reference Bottom Quota/Status Card) */}
            <div className="p-3 border-t border-[hsl(var(--sidebar-border))] shrink-0 space-y-2">
              <div className="rounded-xl border border-border bg-muted/45 p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="h-2 w-2 rounded-full bg-orchid shrink-0" />
                    <span className="text-[11px] font-semibold text-foreground truncate">
                      Netgain OS Live
                    </span>
                  </div>
                  <Badge
                    variant="secondary"
                    className="h-4 px-1.5 text-[9.5px] font-semibold bg-background border border-border text-muted-foreground"
                  >
                    v2.0
                  </Badge>
                </div>
                <div className="h-1.5 w-full rounded-full bg-border/80 overflow-hidden">
                  <div className="h-full w-3/4 rounded-full bg-gradient-to-r from-[#2C1338] to-orchid" />
                </div>
                <div className="flex items-center justify-between text-[10.5px]">
                  <span className="text-muted-foreground truncate">Realtime active</span>
                  {hasPermission('ads', 'read') && <Link
                    href="/reports"
                    onClick={onMobileClose}
                    className="font-semibold text-orchid hover:underline shrink-0"
                  >
                    Reports →
                  </Link>}
                </div>
              </div>
            </div>
          </aside>
        )}
      </div>
    </TooltipProvider>
  )
}
