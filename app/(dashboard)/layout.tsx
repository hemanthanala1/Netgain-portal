'use client'

import { Sidebar } from '@/components/layout/sidebar'
import { TopBar } from '@/components/layout/topbar'
import { useState, useEffect } from 'react'
import { UserProvider, useUser } from '@/components/user-provider'
import { CommandPalette } from '@/components/ui/command-palette'
import { KeyboardShortcuts } from '@/components/ui/keyboard-shortcuts'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'

function DashboardAuthGuard({ children }: { children: React.ReactNode }) {
  const { user, loading } = useUser()
  const router = useRouter()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  useEffect(() => {
    if (!loading && !user) {
      // If a client user account is stored in localStorage, redirect them to the client portal
      const clientSession = typeof window !== 'undefined' ? localStorage.getItem('netgain_client_session') : null
      if (clientSession) {
        router.replace('/client/dashboard')
      } else {
        router.replace('/login')
      }
    }
  }, [user, loading, router])

  // While checking auth, display a clean security verification screen (prevents UI flashing / data leaking)
  if (loading) {
    return (
      <div className="flex h-screen w-full flex-col items-center justify-center bg-background text-foreground space-y-4 select-none">
        <div className="relative flex items-center justify-center">
          <div className="h-16 w-16 rounded-2xl bg-gradient-to-br from-primary/20 via-background to-primary/10 border border-primary/30 flex items-center justify-center p-2.5 shadow-xl animate-pulse">
            <img src="/logo.png" alt="Netgain" className="h-full w-full object-contain" />
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
          <span>Authenticating Netgain Business OS...</span>
        </div>
      </div>
    )
  }

  // If unauthenticated, do not render any dashboard chrome or child page content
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

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-background sm:p-4 md:p-6 lg:p-8">
      <div className="flex flex-1 overflow-hidden bg-card rounded-none sm:rounded-[2.5rem] shadow-none sm:shadow-xl border-0 sm:border sm:border-border/50 ring-0 sm:ring-1 sm:ring-black/5">
        {/* Desktop Sidebar */}
        <div className="hidden md:block">
          <Sidebar />
        </div>

        {/* Mobile Sidebar overlay */}
        {mobileMenuOpen && (
          <div 
            className="fixed inset-0 bg-background/80 backdrop-blur-sm z-40 md:hidden"
            onClick={() => setMobileMenuOpen(false)}
          />
        )}
        
        {/* Mobile Sidebar drawer */}
        <div className={`fixed inset-y-0 left-0 z-50 transform transition-transform duration-300 md:hidden ${mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'}`}>
          <Sidebar onMobileCloseAction={() => setMobileMenuOpen(false)} />
        </div>

        <div className="flex flex-1 flex-col overflow-hidden min-w-0 bg-transparent">
          <TopBar onMenuClickAction={() => setMobileMenuOpen(true)} />
          <main className="flex-1 overflow-y-auto bg-transparent">
            <div className="p-6 md:p-8 max-w-[1440px] mx-auto animate-fade-in transition-all duration-300">
              {children}
            </div>
          </main>
        </div>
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
