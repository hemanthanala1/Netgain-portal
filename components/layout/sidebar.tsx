'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn, getInitials } from '@/lib/utils'
import { useUser } from '@/components/user-provider'
import {
  LayoutDashboard, Users, Briefcase, FileText, Receipt, ClipboardList, HandshakeIcon,
  FolderOpen, Cpu, TrendingUp, MessageSquare, UserCog, Settings, PanelLeftClose,
  PanelLeftOpen, Zap, FileCode2, X, DollarSign, Calendar, Sparkles, BookOpen,
  Brain, LifeBuoy, PieChart, Search, ChevronDown
} from 'lucide-react'
import { useState, useEffect } from 'react'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'

const navGroups = [
  {
    id: 'workspace',
    label: 'Workspace',
    items: [
      { href: '/dashboard', icon: LayoutDashboard, label: 'Overview' },
    ],
  },
  {
    id: 'business',
    label: 'Business',
    items: [
      { href: '/crm', icon: Users, label: 'CRM' },
      { href: '/services', icon: Briefcase, label: 'Services Library' },
      { href: '/documents/quotations', icon: FileText, label: 'Quotations' },
      { href: '/documents/invoices', icon: Receipt, label: 'Invoices' },
      { href: '/documents/sow', icon: ClipboardList, label: 'Scope of Work' },
      { href: '/documents/agreements', icon: HandshakeIcon, label: 'Agreements' },
      { href: '/documents/vault', icon: FolderOpen, label: 'Documents Vault' },
      { href: '/finance', icon: DollarSign, label: 'Finance' },
    ],
  },
  {
    id: 'operations',
    label: 'Operations',
    items: [
      { href: '/projects', icon: Briefcase, label: 'Project Workspace' },
      { href: '/meetings', icon: Calendar, label: 'Meetings' },
      { href: '/communications', icon: MessageSquare, label: 'Communications' },
      { href: '/support', icon: LifeBuoy, label: 'Support' },
    ],
  },
  {
    id: 'ai-studio',
    label: 'AI Studio',
    items: [
      { href: '/ai-hub', icon: Zap, label: 'AI Hub Dashboard' },
      { href: '/ai-hub/skills', icon: Sparkles, label: 'Skills Library' },
      { href: '/ai-hub/prompts', icon: BookOpen, label: 'Prompt Library' },
      { href: '/ai-hub/knowledge', icon: FolderOpen, label: 'Knowledge Base' },
      { href: '/ai-hub/providers', icon: Cpu, label: 'AI Providers' },
      { href: '/campaign-strategy', icon: TrendingUp, label: 'Campaign Strategy' },
      { href: '/prd', icon: FileCode2, label: 'Development Blueprint' },
      { href: '/marketing', icon: Brain, label: 'Marketing Intelligence' },
    ],
  },
  {
    id: 'analytics',
    label: 'Analytics',
    items: [
      { href: '/reports', icon: PieChart, label: 'Enterprise Reports' },
    ],
  },
  {
    id: 'administration',
    label: 'Administration',
    items: [
      { href: '/team', icon: UserCog, label: 'Team Management' },
      { href: '/settings', icon: Settings, label: 'Settings' },
    ],
  },
]

export function Sidebar({ onMobileCloseAction: onMobileClose }: { onMobileCloseAction?: () => void }) {
  const pathname = usePathname()
  const [collapsed, setCollapsed] = useState(false)
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({})
  const { user } = useUser()
  const isExpanded = !collapsed || !!onMobileClose

  const [companyName, setCompanyName] = useState('NETGAIN STUDIO')
  const [companyLogo, setCompanyLogo] = useState('/logo.png')

  useEffect(() => {
    const savedCollapsed = localStorage.getItem('nbos-sidebar-collapsed')
    if (savedCollapsed === 'true' && !onMobileClose) {
      setCollapsed(true)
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

  const toggleCollapsed = () => {
    const next = !collapsed
    setCollapsed(next)
    localStorage.setItem('nbos-sidebar-collapsed', String(next))
  }

  const toggleGroup = (id: string) => {
    setCollapsedGroups(prev => ({ ...prev, [id]: !prev[id] }))
  }

  const openCommandPalette = () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))
  }

  return (
    <aside
      className={cn(
        'relative flex h-full flex-col bg-[hsl(var(--sidebar-bg))] border-r border-[hsl(var(--sidebar-border))] transition-[width] duration-200 ease-out shrink-0 select-none',
        isExpanded ? 'w-[244px]' : 'w-[68px]'
      )}
    >
      {/* ── Brand Header ── */}
      <div className={cn(
        'flex h-14 items-center border-b border-[hsl(var(--sidebar-border))] shrink-0 px-3',
        isExpanded ? 'justify-between' : 'justify-center'
      )}>
        {isExpanded ? (
          <Link href="/dashboard" onClick={onMobileClose} className="flex items-center gap-2.5 min-w-0">
            <img
              src={companyLogo}
              className="h-7 w-7 rounded-lg object-contain shrink-0"
              alt={`${companyName} Logo`}
            />
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-foreground truncate tracking-tight uppercase leading-tight">
                {companyName}
              </p>
              <p className="text-[10px] text-primary font-semibold tracking-widest uppercase leading-tight">
                Business OS
              </p>
            </div>
          </Link>
        ) : (
          <button
            onClick={toggleCollapsed}
            title="Expand sidebar"
            className="p-1.5 rounded-lg hover:bg-accent transition-colors"
          >
            <img src={companyLogo} className="h-7 w-7 rounded-lg object-contain" alt={`${companyName} Logo`} />
          </button>
        )}

        {isExpanded && !onMobileClose && (
          <button
            onClick={toggleCollapsed}
            title="Collapse sidebar"
            aria-label="Collapse sidebar"
            className="hidden md:flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        )}

        {onMobileClose && (
          <button
            onClick={onMobileClose}
            aria-label="Close navigation menu"
            className="md:hidden p-1.5 text-muted-foreground hover:text-foreground rounded-lg hover:bg-accent transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* ── Quick Search Trigger ── */}
      <div className="px-2.5 pt-3 pb-1 shrink-0">
        <button
          type="button"
          onClick={openCommandPalette}
          title="Quick Search (Ctrl+K)"
          className={cn(
            'flex items-center w-full rounded-lg border border-border/80 bg-muted/40 text-xs text-muted-foreground hover:text-foreground hover:bg-accent/70 transition-colors',
            isExpanded ? 'justify-between px-2.5 h-8' : 'justify-center h-8 w-8 mx-auto'
          )}
        >
          <span className="flex items-center gap-2">
            <Search className="h-3.5 w-3.5 shrink-0" />
            {isExpanded && <span>Search</span>}
          </span>
          {isExpanded && (
            <kbd className="text-[10px] font-mono bg-background px-1.5 py-0.5 rounded border border-border text-muted-foreground">
              ⌘K
            </kbd>
          )}
        </button>
      </div>

      {/* ── Grouped Navigation ── */}
      <nav className="flex-1 overflow-y-auto py-2 px-2.5 space-y-4 no-scrollbar" aria-label="Main navigation">
        {navGroups.map((group) => {
          const isGroupCollapsed = !!collapsedGroups[group.id]
          return (
            <div key={group.id} className="space-y-0.5">
              {isExpanded ? (
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id)}
                  className="flex items-center justify-between w-full px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground/70 hover:text-foreground transition-colors"
                >
                  <span>{group.label}</span>
                  <ChevronDown
                    className={cn(
                      'h-3 w-3 transition-transform duration-150',
                      isGroupCollapsed && '-rotate-90'
                    )}
                  />
                </button>
              ) : (
                <div className="my-1.5 mx-auto h-px w-6 bg-border" />
              )}

              {(!isGroupCollapsed || !isExpanded) && (
                <div className="space-y-0.5">
                  {group.items.map((item) => {
                    const isActive = item.href === '/ai-hub'
                      ? pathname === '/ai-hub'
                      : pathname === item.href || pathname.startsWith(item.href + '/')
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        title={!isExpanded ? item.label : undefined}
                        onClick={onMobileClose}
                      >
                        <div
                          className={cn(
                            'sidebar-item',
                            isActive && 'active',
                            !isExpanded && 'justify-center px-0 py-2'
                          )}
                        >
                          <item.icon className={cn('shrink-0', !isExpanded ? 'h-[18px] w-[18px]' : 'h-4 w-4')} />
                          {isExpanded && (
                            <span className="truncate">{item.label}</span>
                          )}
                        </div>
                      </Link>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}
      </nav>

      {/* ── Footer (Collapse + User Profile) ── */}
      <div className="border-t border-[hsl(var(--sidebar-border))] p-2.5 space-y-1.5 shrink-0">
        {!isExpanded && !onMobileClose && (
          <button
            onClick={toggleCollapsed}
            title="Expand sidebar"
            aria-label="Expand sidebar"
            className="hidden md:flex items-center justify-center w-full h-8 rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        )}

        <Link href="/profile" onClick={onMobileClose} title={!isExpanded ? 'My Profile' : undefined}>
          <div
            className={cn(
              'flex items-center gap-2.5 rounded-lg p-2 hover:bg-accent transition-colors cursor-pointer border border-transparent hover:border-border/60',
              !isExpanded && 'justify-center p-1.5'
            )}
          >
            <div className="relative shrink-0">
              <Avatar className="h-7 w-7 ring-1 ring-border">
                {user?.avatar_url && <AvatarImage src={user.avatar_url} />}
                <AvatarFallback className="bg-primary text-primary-foreground text-[10px] font-semibold">
                  {user ? getInitials(user.name) : 'U'}
                </AvatarFallback>
              </Avatar>
              <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-[hsl(var(--sidebar-bg))]" />
            </div>
            {isExpanded && (
              <div className="overflow-hidden flex-1 min-w-0">
                <p className="text-xs font-semibold text-foreground truncate leading-tight">
                  {user?.name || 'Staff Member'}
                </p>
                <p className="text-[10px] text-muted-foreground truncate leading-tight mt-0.5">
                  {user?.role || 'Staff'}
                </p>
              </div>
            )}
          </div>
        </Link>
      </div>
    </aside>
  )
}
