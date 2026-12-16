'use client'

import { Sidebar } from '@/components/layout/sidebar'
import { TopBar } from '@/components/layout/topbar'
import { useState, useEffect } from 'react'
import { UserProvider, useUser } from '@/components/user-provider'
import { CommandPalette } from '@/components/ui/command-palette'
import { KeyboardShortcuts } from '@/components/ui/keyboard-shortcuts'
import { usePathname, useRouter } from 'next/navigation'
import { Loader2 } from '@/components/ui/icons'
import { usePermissions } from '@/hooks/use-permissions'
import { getRequiredModuleForPathname } from '@/lib/permissions'
import { PermissionDeniedState } from '@/components/ui/permission-denied'

function DashboardAuthGuard({ children }: { children: React.ReactNode }) {
  const { user, loading } = useUser()
  const router = useRouter()
  const pathname = usePathname()
  const { hasPermission } = usePermissions()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  useEffect(() => {
    document.getElementById('workspace')?.scrollTo(0, 0)
  }, [pathname])

  useEffect(() => {
    if (!loading && !user) {
      const clientSession = typeof window !== 'undefined' ? localStorage.getItem('netgain_client_session') : null
      if (clientSession) {
        router.replace('/client/dashboard')
      } else {
        router.replace('/login')
      }
    }
  }, [user, loading, router])

  if (loading) {
    return (
      <div className="flex h-screen w-full flex-col items-center justify-center bg-background text-foreground space-y-4 select-none">
        <div className="relative flex items-center justify-center">
          <div className="h-14 w-14 rounded-xl bg-card border border-border flex items-center justify-center p-2.5 shadow-sm">
            <img src="/logo.png" alt="Netgain" className="h-full w-full object-contain" />
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs font-medium tracking-wide text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
          <span>Opening your workspace…</span>
        </div>
      </div>
    )
  }

  if (!user) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-background text-foreground">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
          <span>Redirecting to secure login...</span>
        </div>
      </div>
    )
  }

  const requiredModule = getRequiredModuleForPathname(pathname)
  const canAccessRoute = requiredModule !== undefined
    && (requiredModule === null || hasPermission(requiredModule, 'read'))

  return (
    <div className="flex flex-col md:flex-row h-[100dvh] w-full overflow-hidden bg-background">
      <a href="#workspace" className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:bg-card focus:p-3">Skip to content</a>
      <Sidebar open={mobileMenuOpen} onOpenChange={setMobileMenuOpen} />

      {/* Main Content Workspace */}
      <div className="flex flex-1 flex-col overflow-hidden min-w-0 bg-background">
        <TopBar onMenuClickAction={() => setMobileMenuOpen(true)} />
        <main id="workspace" tabIndex={-1} className="flex-1 overflow-y-auto bg-background">
          <div className="px-4 sm:px-6 lg:px-8 pt-4 pb-8 md:pt-5 max-w-[1440px] mx-auto">
            {canAccessRoute ? children : <PermissionDeniedState />}
          </div>
        </main>
      </div>
    </div>
  )
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <UserProvider>
      <DashboardAuthGuard>{children}</DashboardAuthGuard>
      <CommandPalette />
      <KeyboardShortcuts />
    </UserProvider>
  )
}
