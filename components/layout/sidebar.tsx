'use client'

import { useState, useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { usePermissions } from '@/hooks/use-permissions'
import { WorkspaceNav } from './workspace-nav'
import { AccountMenu } from './topbar'

const navGroups = [
  {
    id: 'workspace',
    label: 'Workspace',
    items: [
      { href: '/dashboard', icon: 'overview' as const, label: 'Overview' },
      { href: '/reports', icon: 'chart' as const, label: 'Reports', permission: 'ads' },
      { href: '/support', icon: 'support' as const, label: 'Support', permission: 'support' },
    ],
  },
  {
    id: 'business',
    label: 'Business',
    items: [
      { href: '/crm', icon: 'clients' as const, label: 'CRM & Clients', permission: 'crm' },
      { href: '/services', icon: 'layers' as const, label: 'Services', permission: 'services' },
      { href: '/documents', icon: 'document' as const, label: 'Documents', permission: 'documents' },
      { href: '/finance', icon: 'wallet' as const, label: 'Finance', permission: 'finance' },
    ],
  },
  {
    id: 'operations',
    label: 'Operations',
    items: [
      { href: '/projects', icon: 'folder' as const, label: 'Projects', permission: 'projects' },
      { href: '/meetings', icon: 'calendar' as const, label: 'Meetings', permission: 'meetings' },
      { href: '/communications', icon: 'chat' as const, label: 'Communications', permission: 'communications' },
    ],
  },
  {
    id: 'ai-studio',
    label: 'AI Studio',
    items: [
      { href: '/ai-hub', icon: 'spark' as const, label: 'AI Studio', permission: 'ai_hub' },
    ],
  },
  {
    id: 'administration',
    label: 'Administration',
    items: [
      { href: '/team', icon: 'team' as const, label: 'Team', permission: 'team' },
      { href: '/settings', icon: 'settings' as const, label: 'Settings', permission: 'settings' },
    ],
  },
]

export function Sidebar({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const pathname = usePathname()
  const { hasPermission } = usePermissions()
  const [companyName, setCompanyName] = useState('Netgain Studio')
  const [companyLogo, setCompanyLogo] = useState('/logo.png')
  const groups = navGroups.map(group => ({
    label: group.label,
    items: group.items
      .filter(item => !item.permission || hasPermission(item.permission, 'read'))
      .map(item => ({ ...item, active: pathname === item.href || pathname.startsWith(item.href + '/') })),
  })).filter(group => group.items.length)
  const items = groups.flatMap(group => group.items)
  const shortcuts = ['/dashboard', '/projects', '/reports', '/communications', '/documents', '/crm']
    .flatMap(href => items.filter(item => item.href === href))
    .slice(0, 4)
    .map(item => ({ ...item, label: item.href === '/communications' ? 'Chat' : item.href === '/crm' ? 'CRM' : item.label }))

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

  return (
    <WorkspaceNav name={companyName} logo={companyLogo} subtitle="Team workspace"
      groups={groups} shortcuts={shortcuts} open={open} onOpenChange={onOpenChange}
      footer={<AccountMenu onNavigate={() => onOpenChange(false)} />} storageKey="nbos-sidebar-collapsed" />
  )
}
