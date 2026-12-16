'use client'

import { clearDocumentSession } from '@/lib/document-pdf-session'
import { usePathname, useRouter } from 'next/navigation'
import {
  Moon, Sun, Bell, Search, Plus, Settings, User, LogOut, Shield,
  X, Check, AlertCircle, Info, BellRing, ChevronDown
} from '@/components/ui/icons'
import { useTheme } from 'next-themes'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Popover, PopoverContent, PopoverTrigger,
} from '@/components/ui/popover'
import {notificationEnabled, brandTokens} from '@/lib/workspace-settings'
import { useState, useMemo, useEffect, useRef } from 'react'
import { cn, getInitials } from '@/lib/utils'
import Link from 'next/link'
import { useUser } from '@/components/user-provider'
import { usePermissions } from '@/hooks/use-permissions'
import { GlobalSearch } from '@/components/ui/global-search'
import { supabase, isSupabaseConfigured } from '@/lib/supabase'
import { useToast } from '@/hooks/use-toast'
import { usePushNotifications } from '@/hooks/use-push-notifications'

const breadcrumbMap: Record<string, { module: string; page: string }> = {
  '/dashboard': { module: 'Workspace', page: 'Overview' },
  '/crm': { module: 'Business', page: 'CRM' },
  '/crm/business-types': { module: 'Business', page: 'Business Types' },
  '/services': { module: 'Business', page: 'Services Library' },
  '/documents/quotations': { module: 'Business', page: 'Quotations' },
  '/documents/invoices': { module: 'Documents', page: 'Invoices' },
  '/documents/sow': { module: 'Business', page: 'Scope of Work' },
  '/documents/agreements': { module: 'Business', page: 'Agreements' },
  '/documents/vault': { module: 'Business', page: 'Documents Vault' },
  '/finance': { module: 'Business', page: 'Finance' },
  '/projects': { module: 'Operations', page: 'Project Workspace' },
  '/meetings': { module: 'Operations', page: 'Meetings' },
  '/communications': { module: 'Operations', page: 'Communications' },
  '/support': { module: 'Operations', page: 'Support' },
  '/ai-hub': { module: 'AI Studio', page: 'AI Hub Dashboard' },
  '/ai-hub/skills': { module: 'AI Studio', page: 'Skills Library' },
  '/ai-hub/prompts': { module: 'AI Studio', page: 'Prompt Library' },
  '/ai-hub/knowledge': { module: 'AI Studio', page: 'Knowledge Base' },
  '/ai-hub/providers': { module: 'AI Studio', page: 'AI Providers' },
  '/campaign-strategy': { module: 'AI Studio', page: 'Campaign Strategy' },
  '/prd': { module: 'AI Studio', page: 'Development Blueprint' },
  '/marketing': { module: 'AI Studio', page: 'Marketing Intelligence' },
  '/reports': { module: 'Workspace', page: 'Reports' },
  '/team': { module: 'Administration', page: 'Team Management' },
  '/settings': { module: 'Administration', page: 'Settings' },
  '/profile': { module: 'Account', page: 'My Profile' },
}

function resolveBreadcrumb(pathname: string): { module: string; page: string } {
  if (breadcrumbMap[pathname]) return breadcrumbMap[pathname]
  if (pathname.startsWith('/crm/')) return { module: 'Business', page: 'Client Profile' }
  if (pathname.startsWith('/meetings/')) return { module: 'Operations', page: 'Meeting Details' }
  if (pathname.startsWith('/reports/')) return { module: 'Analytics', page: 'Report Details' }
  return { module: 'Netgain Studio', page: 'Business OS' }
}

const QUICK_ADD_ITEMS = [
  { label: 'New Client / Lead', href: '/crm?autoOpen=true', permission: 'crm' },
  { label: 'New Quotation', href: '/documents/quotations?autoOpen=true', permission: 'documents' },
  { label: 'New Invoice', href: '/documents/invoices?autoOpen=true', permission: 'documents' },
  { label: 'New Scope of Work', href: '/documents/sow?autoOpen=true', permission: 'documents' },
  { label: 'New Project', href: '/projects?autoOpen=true', permission: 'projects' },
  { label: 'Schedule Meeting', href: '/meetings?autoOpen=true', permission: 'meetings' },
]

const notifIcon: Record<string, React.ReactNode> = {
  info: <Info className="h-3.5 w-3.5 text-sky-500" />,
  warning: <AlertCircle className="h-3.5 w-3.5 text-amber-500" />,
  success: <Check className="h-3.5 w-3.5 text-emerald-500" />,
}

function getGroupForNotification(n: any): 'Today' | 'Yesterday' | 'This Week' {
  if (!n.created_at) {
    if (n.time?.includes('min') || n.time?.includes('hr') || n.time?.includes('now')) return 'Today'
    if (n.time?.toLowerCase().includes('yesterday')) return 'Yesterday'
    return 'This Week'
  }
  const created = new Date(n.created_at)
  const today = new Date()
  const diffTime = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime() - new Date(created.getFullYear(), created.getMonth(), created.getDate()).getTime()
  const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24))
  if (diffDays === 0) return 'Today'
  if (diffDays === 1) return 'Yesterday'
  return 'This Week'
}

function getCategoryForNotification(n: any): string {
  if (n.category) return n.category
  const title = (n.title || '').toLowerCase()
  const body = (n.body || '').toLowerCase()
  if (title.includes('quote') || body.includes('quote')) return 'Documents'
  if (title.includes('invoice') || body.includes('payment')) return 'Finance'
  if (title.includes('sow') || body.includes('agreement')) return 'Documents'
  if (title.includes('project') || title.includes('milestone')) return 'Projects'
  if (title.includes('meeting')) return 'Meetings'
  if (title.includes('client') || title.includes('crm')) return 'CRM'
  if (title.includes('ticket') || title.includes('support')) return 'Support'
  return 'System'
}

function getLinkForNotification(n: any): string {
  if (n.link) return n.link
  const category = getCategoryForNotification(n)
  const map: Record<string, string> = {
    Documents: '/documents/vault',
    Finance: '/documents/invoices',
    Projects: '/projects',
    Meetings: '/meetings',
    CRM: '/crm',
    Support: '/support'
  }
  return map[category] || '/dashboard'
}

export function TopBar({ onMenuClickAction: onMenuClick }: { onMenuClickAction?: () => void }) {
  const pathname = usePathname()
  const router = useRouter()
  const { theme, setTheme } = useTheme()
  const breadcrumb = resolveBreadcrumb(pathname)
  const [allNotifications, setNotifs] = useState<any[]>([])
  const [preferences,setPreferences]=useState<Record<string,any>>({})
  const currentCompany=useRef<Record<string,any>>({})
  useEffect(()=>{
    let active=true, changed=false
    function update(c:Record<string,any>) {
      currentCompany.current=c
      setPreferences(c)
    }
    function handleChange(event:Event) {changed=true; update((event as CustomEvent).detail)}
    window.addEventListener('company-settings-updated',handleChange)
    import('@/lib/download-helper').then(m => m.fetchSharedSettings()).then(data=>{
      if(active&&!changed&&data?.company) update(data.company)
    }).catch(()=>{})
    return ()=>{active=false;window.removeEventListener('company-settings-updated',handleChange)}
  },[])
  useEffect(()=>{
    const {primary,slate}=brandTokens(preferences)
    const root=document.documentElement
    const keys:Record<string,string>={}
    if(primary) Object.assign(keys,{'--primary':primary.css,'--primary-foreground':primary.text,'--ring':primary.css})
    if(slate) Object.assign(keys,{'--workspace-slate':slate.css,'--workspace-slate-text':slate.text})
    for(const [key,value] of Object.entries(keys)) root.style.setProperty(key,value)
    return ()=>{for(const key of Object.keys(keys)) root.style.removeProperty(key)}
  },[preferences])
  const notifs=useMemo(()=>allNotifications.filter(n=>notificationEnabled(preferences,n)),[allNotifications,preferences])
  const [filterCategory, setFilterCategory] = useState('All')
  const unreadCount = notifs.filter(n => !n.read).length
  const { user } = useUser()
  const { hasPermission } = usePermissions()
  const visibleQuickAddItems = pathname.startsWith('/crm/') ? [] : QUICK_ADD_ITEMS.filter(item =>
    !(pathname === '/crm' && item.permission === 'crm') && hasPermission(item.permission, 'create'))
  const { toast } = useToast()
  const [showPushBanner, setShowPushBanner] = useState(false)

  const { permission, isSupported, isRegistering, requestPermission } = usePushNotifications({
    userType: 'admin',
    userId: user?.id || '',
    enabled: !!user?.id,
  })

  useEffect(() => {
    if (isSupported && permission === 'default' && user?.id) {
      const timer = setTimeout(() => setShowPushBanner(true), 2000)
      return () => clearTimeout(timer)
    }
    if (permission === 'granted' || permission === 'denied') {
      let active = true
      queueMicrotask(() => {
        if (active) setShowPushBanner(false)
      })
      return () => {
        active = false
      }
    }
  }, [isSupported, permission, user?.id])

  const handleEnablePush = async () => {
    const granted = await requestPermission()
    setShowPushBanner(false)
    if (granted) {
      toast({ title: 'Notifications enabled', description: 'You will now receive real-time alerts even when the tab is closed.' })
    }
  }

  const filteredNotifs = useMemo(() => {
    return notifs.filter((n: any) => {
      if (filterCategory === 'All') return true
      return getCategoryForNotification(n).toLowerCase() === filterCategory.toLowerCase()
    })
  }, [notifs, filterCategory])

  const groupedNotifs = useMemo(() => {
    const groups: Record<'Today' | 'Yesterday' | 'This Week', any[]> = { Today: [], Yesterday: [], 'This Week': [] }
    filteredNotifs.forEach((n: any) => {
      groups[getGroupForNotification(n)].push(n)
    })
    return groups
  }, [filteredNotifs])

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      let active = true
      queueMicrotask(() => {
        if (active) setNotifs([])
      })
      return () => {
        active = false
      }
    }
    const fetchNotifs = async () => {
      const { data } = await supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(30)
      if (data) setNotifs(data)
    }
    fetchNotifs()
    const channelId = `notifs_${Math.random().toString(36).substring(2, 9)}`
    const channel = supabase.channel(channelId)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications' }, (payload) => {
        if (payload.eventType === 'INSERT') {
          const newNotif = { ...(payload.new as any) }
          if (!newNotif.time) newNotif.time = 'Just now'
          setNotifs(prev => {
            if (prev.some(n => n.id === newNotif.id)) return prev
            return [newNotif, ...prev].slice(0, 30)
          })
          if(notificationEnabled(currentCompany.current,newNotif)) toast({ title: newNotif.title, description: newNotif.body })
        } else if (payload.eventType === 'UPDATE') {
          setNotifs(prev => prev.map(n => n.id === payload.new.id ? payload.new : n))
        } else if (payload.eventType === 'DELETE') {
          setNotifs(prev => prev.filter(n => n.id !== payload.old.id))
        }
      })
      .subscribe((status) => {
        if (status === 'CHANNEL_ERROR') {
          console.warn('[TopBar] Realtime notification channel error — refetching')
          fetchNotifs()
        }
      })
    return () => { supabase.removeChannel(channel) }
  }, [toast])

  const markAllRead = async () => {
    setNotifs(notifs.map(n => ({ ...n, read: true })))
    if (isSupabaseConfigured()) await supabase.from('notifications').update({ read: true }).eq('read', false)
  }
  const markRead = async (id: string) => {
    setNotifs(notifs.map(n => n.id === id ? { ...n, read: true } : n))
    if (isSupabaseConfigured()) await supabase.from('notifications').update({ read: true }).eq('id', id)
  }
  const dismiss = async (id: string) => {
    setNotifs(notifs.filter(n => n.id !== id))
    if (isSupabaseConfigured()) await supabase.from('notifications').delete().eq('id', id)
  }

  return (
    <>
      {showPushBanner && (
        <div className="fixed bottom-20 md:bottom-4 w-[min(94vw,384px)] left-1/2 -translate-x-1/2 z-50 animate-in slide-in-from-bottom-4 duration-300">
          <div className="flex items-center gap-3 bg-card border border-border shadow-lg rounded-xl px-4 py-3 max-w-sm">
            <div className="flex-shrink-0 h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center">
              <BellRing className="h-4 w-4 text-primary" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-foreground leading-tight">Enable notifications</p>
              <p className="text-[11px] text-muted-foreground leading-snug mt-0.5">Get instant alerts for client activity & documents</p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <Button size="sm" className="h-7 text-[11px] px-2.5" onClick={handleEnablePush} disabled={isRegistering}>
                {isRegistering ? 'Enabling...' : 'Enable'}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-muted-foreground hover:text-foreground hover:bg-accent"
                onClick={() => setShowPushBanner(false)}
                aria-label="Dismiss notification prompt"
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </div>
      )}

      <header className="portal-toolbar">
        <button type="button" onClick={onMenuClick} aria-label="Open workspace menu" className="flex min-w-0 items-center gap-2 text-left md:hidden">
          <img src="/logo.png" alt="" className="size-8 rounded-full bg-neutral-950 p-1" />
          <span className="truncate text-sm font-semibold tracking-tight">Netgain Studio
            <span className="hidden min-[360px]:block text-[10px] font-normal text-muted-foreground">Team workspace</span>
          </span>
        </button>
        <div className="portal-crumb">
          <span>{breadcrumb.module}</span>
          <span aria-hidden="true">/</span><strong>{breadcrumb.page}</strong>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <div className="hidden w-52 md:block xl:w-60"><GlobalSearch /></div>
          <Popover>
            <PopoverTrigger asChild>
              <Button aria-label="Search workspace" variant="outline" size="icon" className="rounded-full border-border md:hidden">
                <Search />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-[min(22rem,calc(100vw-1rem))] p-2">
              <GlobalSearch />
            </PopoverContent>
          </Popover>
          {/* Theme Switcher */}
          <Button
            variant="outline"
            size="icon"
            className="size-9 relative shadow-none border-border"
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            aria-label="Toggle color theme"
            title="Switch Light / Dark Mode"
          >
            <Sun className="h-4 w-4 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
            <Moon className="absolute h-4 w-4 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
          </Button>

          {/* Notifications */}
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" size="icon" className="size-9 relative shadow-none border-border" aria-label="Notifications">
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-destructive text-destructive-foreground text-[9px] font-bold flex items-center justify-center ring-2 ring-card">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-[calc(100vw-32px)] max-w-sm sm:w-96 p-0 border-border bg-popover rounded-xl shadow-lg" sideOffset={8}>
              <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-muted/30">
                <div>
                  <p className="text-sm font-semibold text-foreground">Notifications</p>
                  {unreadCount > 0 && <p className="text-[11px] text-muted-foreground">{unreadCount} unread</p>}
                </div>
                {unreadCount > 0 && (
                  <Button variant="ghost" size="sm" className="h-7 text-xs text-primary hover:text-primary" onClick={markAllRead}>
                    Mark all read
                  </Button>
                )}
              </div>

              <div className="flex items-center gap-1.5 px-3 py-2 border-b border-border bg-card overflow-x-auto no-scrollbar">
                {['All', 'CRM', 'Projects', 'Documents', 'Meetings', 'Finance', 'Support', 'System'].map(cat => (
                  <Button
                    key={cat}
                    type="button"
                    size="sm"
                    variant={filterCategory === cat ? 'default' : 'outline'}
                    onClick={() => setFilterCategory(cat)}
                    className={cn(
                      'text-[11px] font-medium h-6 px-2.5 py-0.5 rounded-md shrink-0',
                      filterCategory === cat
                        ? 'bg-foreground text-background border-foreground hover:bg-foreground/90'
                        : 'bg-transparent text-muted-foreground border-border hover:text-foreground'
                    )}
                  >
                    {cat}
                  </Button>
                ))}
              </div>

              <ScrollArea className="max-h-[360px]">
                <div className="divide-y divide-border/60">
                  {filteredNotifs.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                      <Bell className="h-7 w-7 mb-2.5 opacity-25" />
                      <p className="text-sm font-medium">All caught up</p>
                      <p className="text-xs opacity-75">No notifications in {filterCategory}</p>
                    </div>
                  ) : (
                    (['Today', 'Yesterday', 'This Week'] as const).map(group => {
                      const list = groupedNotifs[group]
                      if (list.length === 0) return null
                      return (
                        <div key={group} className="py-1">
                          <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider px-4 py-1.5">{group}</p>
                          {list.map((n: any) => (
                            <div
                              key={n.id}
                              className={cn('group relative flex items-start gap-3 px-4 py-2.5 transition-colors hover:bg-muted/50', !n.read && 'bg-primary/5')}
                            >
                              <Button
                                type="button"
                                variant="ghost"
                                aria-label={`Open notification: ${n.title}`}
                                onClick={() => { markRead(n.id); router.push(getLinkForNotification(n)) }}
                                className="absolute inset-0 z-10 h-full w-full rounded-none p-0 opacity-0 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                <span className="sr-only">Open notification: {n.title}</span>
                              </Button>
                              <div className="mt-0.5 shrink-0 bg-background p-1.5 rounded-md border border-border">
                                {notifIcon[n.type] || notifIcon.info}
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="flex items-start justify-between gap-2">
                                  <p className={cn('text-xs font-medium leading-tight', !n.read ? 'text-foreground' : 'text-muted-foreground')}>
                                    {n.title}
                                  </p>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    onClick={e => { e.stopPropagation(); dismiss(n.id) }}
                                    aria-label="Dismiss notification"
                                    className="relative z-20 h-5 w-5 text-muted-foreground/0 group-hover:text-muted-foreground focus-visible:text-muted-foreground hover:!text-foreground shrink-0"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </Button>
                                </div>
                                <p className="text-xs text-muted-foreground mt-1 leading-snug line-clamp-2">{n.body}</p>
                                {n.time && <p className="text-[10px] font-medium text-muted-foreground mt-1">{n.time}</p>}
                              </div>
                              {!n.read && <div className="h-1.5 w-1.5 rounded-full bg-primary shrink-0 mt-1.5" />}
                            </div>
                          ))}
                        </div>
                      )
                    })
                  )}
                </div>
              </ScrollArea>
            </PopoverContent>
          </Popover>


          {visibleQuickAddItems.length > 0 && <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" className="size-9 p-0 md:w-auto md:px-3 md:bg-card md:border md:text-foreground md:hover:bg-muted md:order-first xl:order-none">
                <Plus className="h-3.5 w-3.5" />
                <span className="sr-only md:not-sr-only">Create</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuLabel className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                Create Record
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              {visibleQuickAddItems.map(item => (
                <DropdownMenuItem key={item.href} asChild className="text-xs cursor-pointer">
                  <Link href={item.href}>{item.label}</Link>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>}

        </div>
      </header>
    </>
  )
}

export function AccountMenu({ onNavigate }: { onNavigate: () => void }) {
  const router = useRouter()
  const { user } = useUser()
  const { hasPermission } = usePermissions()
  const handleSignOut = async () => {
    if (isSupabaseConfigured()) {
      const { data: { session } } = await supabase.auth.getSession()
      if (session?.user?.email) {
        await supabase.from('system_activities').insert({ user_name: session.user.email, action: 'User signed out', module: 'auth' })
      }
      clearDocumentSession()
      await supabase.auth.signOut()
    }
    document.cookie = 'nbos-session=; path=/; expires=Thu, 01 Jan 1970 00:00:00 UTC;'
    document.cookie = 'sb-access-token=; path=/; expires=Thu, 01 Jan 1970 00:00:00 UTC;'
    const { invalidateCache } = await import('@/lib/data-cache')
    invalidateCache('user_profile')
    router.push('/login')
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button aria-label="Account options" variant="ghost" className="h-11 w-full justify-center gap-2 rounded-xl p-1.5">
          <Avatar className="h-7 w-7 ring-1 ring-border">
            {user?.avatar_url && <AvatarImage src={user.avatar_url} />}
            <AvatarFallback className="bg-primary text-primary-foreground text-[11px] font-semibold">
              {user ? getInitials(user.name) : 'U'}
            </AvatarFallback>
          </Avatar>
          <div className="nav-copy flex flex-1 min-w-0 flex-col items-start text-left">
            <span className="w-full truncate text-xs font-semibold leading-tight text-foreground">{user?.name || 'Staff Member'}</span>
            <span className="text-[10px] text-muted-foreground leading-tight">{user?.role || 'Staff'}</span>
          </div>
          <ChevronDown className="h-3.5 w-3.5 text-muted-foreground nav-copy" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60 rounded-xl shadow-lg border-border p-1" sideOffset={8}>
        <div className="px-2.5 py-2.5 mb-1 bg-muted/50 rounded-lg">
          <div className="flex items-center gap-2.5">
            <Avatar className="h-9 w-9 ring-1 ring-border">
              {user?.avatar_url && <AvatarImage src={user.avatar_url} />}
              <AvatarFallback className="bg-primary text-primary-foreground text-xs font-semibold">
                {user ? getInitials(user.name) : 'U'}
              </AvatarFallback>
            </Avatar>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-foreground truncate">{user?.name || 'Not Authenticated'}</p>
              <p className="text-[11px] text-muted-foreground truncate">{user?.email || ''}</p>
              <span className="inline-flex mt-1 px-1.5 py-0.5 rounded text-[9px] font-semibold uppercase tracking-wider bg-primary text-primary-foreground">
                {user?.role || 'No Role'}
              </span>
            </div>
          </div>
        </div>

        <DropdownMenuItem onSelect={onNavigate} asChild className="rounded-md gap-2 cursor-pointer py-1.5 text-xs">
          <Link href="/profile"><User className="h-3.5 w-3.5 text-muted-foreground" /> My Profile</Link>
        </DropdownMenuItem>
        {hasPermission('settings', 'read') && <DropdownMenuItem onSelect={onNavigate} asChild className="rounded-md gap-2 cursor-pointer py-1.5 text-xs">
          <Link href="/settings"><Settings className="h-3.5 w-3.5 text-muted-foreground" /> Workspace Settings</Link>
        </DropdownMenuItem>}
        {hasPermission('team', 'read') && <DropdownMenuItem onSelect={onNavigate} asChild className="rounded-md gap-2 cursor-pointer py-1.5 text-xs">
          <Link href="/team"><Shield className="h-3.5 w-3.5 text-muted-foreground" /> Manage Team</Link>
        </DropdownMenuItem>}

        <div className="h-px bg-border my-1 mx-1" />

        <DropdownMenuItem
          className="rounded-md gap-2 cursor-pointer py-1.5 text-xs text-destructive focus:text-destructive focus:bg-destructive/10"
          onClick={handleSignOut}
        >
          <LogOut className="h-3.5 w-3.5" /> Sign Out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
