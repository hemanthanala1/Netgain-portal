'use client'

import { useCallback } from 'react'
import { useUser } from '@/components/user-provider'
import { hasPermission as permissionGranted } from '@/lib/permissions'

export function usePermissions() {
  const { user } = useUser()

  const hasPermission = useCallback((mod: string, op: string) => {
    if (!user) return false
    
    if (user.role === 'Founder') return true
    return permissionGranted(user.permissions, mod, op)
  }, [user])

  return {
    hasPermission,
    role: user?.role,
    permissions: user?.permissions || []
  }
}
