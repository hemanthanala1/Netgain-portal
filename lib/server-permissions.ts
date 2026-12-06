import type { SupabaseClient } from '@supabase/supabase-js'

export async function getStaffPermissions(
  supabase: SupabaseClient,
  userId: string,
  email: string
): Promise<{ role: string; permissions: string[] }> {
  const [
    { data: profile, error: profileError },
    { data: member, error: memberError }
  ] = await Promise.all([
    supabase.from('profiles').select('role').eq('id', userId).maybeSingle(),
    supabase.from('team_members').select('role, permissions').eq('email', email).maybeSingle()
  ])

  if (profileError) throw profileError
  if (memberError) throw memberError

  const role = profile?.role || member?.role || 'Employee'
  if (role === 'Founder') return { role, permissions: ['all'] }
  if (Array.isArray(member?.permissions)) return { role, permissions: member.permissions }

  const { data: roleData, error: roleError } = await supabase
    .from('custom_roles')
    .select('permissions')
    .eq('name', role)
    .maybeSingle()
  if (roleError) throw roleError

  return { role, permissions: roleData?.permissions || [] }
}

export function serverHasPermission(
  permissions: string[],
  module: string,
  operation: string
): boolean {
  return permissions.includes('all')
    || permissions.includes(module)
    || permissions.includes(`${module}:${operation}`)
}
