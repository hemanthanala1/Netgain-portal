type Identity = { id: string; email?: string | null; role?: string | null }
type ClientAccount = Identity & { auth_user_id?: string | null }
type Profile = Identity & {
  full_name?: string | null
  updated_at?: string
  settings?: { phone?: string; avatar_url?: string; hourly_rate?: number } | null
}
type TeamMember = Identity & {
  profile_id?: string | null
  name: string
  phone?: string
  status?: string
  projects?: number
  permissions?: string[] | null
  hourly_rate?: number
  joined?: string
}

const key = (value?: string | null) => value?.trim().toLowerCase() || ''

export function employeeDirectory(profiles: Profile[], members: TeamMember[], accounts: ClientAccount[]) {
  // Auth also creates an "Employee" profile for client invitations. Check the
  // client identity before merging, including inactive and pre-link accounts.
  const ids = new Set(accounts.flatMap(a => [key(a.auth_user_id), key(a.id)]).filter(Boolean))
  const emails = new Set(accounts.map(a => key(a.email)).filter(Boolean))
  const isClient = (row: Identity) => ids.has(key(row.id)) || emails.has(key(row.email)) ||
    ['client', 'client account', 'client portal', 'customer'].includes(key(row.role))

  const byId = new Map(profiles.map(p => [key(p.id), p]))
  const byEmail = new Map(profiles.filter(p => key(p.email)).map(p => [key(p.email), p]))
  const linked = new Map<string, TeamMember>()
  const unlinked: TeamMember[] = []
  const excluded = new Set<string>()
  for (const member of members) {
    const profile = byId.get(key(member.profile_id)) || byId.get(key(member.id)) || byEmail.get(key(member.email))
    if (isClient(member) || ids.has(key(member.profile_id)) || (profile && isClient(profile))) {
      if (profile) excluded.add(profile.id)
      continue
    }
    if (profile) linked.set(profile.id, member)
    else unlinked.push(member)
  }

  const staff = profiles.filter(p => !isClient(p) && !excluded.has(p.id)).map(profile => {
    const member = linked.get(profile.id)
    return {
      id: profile.id,
      name: profile.full_name || member?.name || profile.email?.split('@')[0] || 'Unknown',
      email: profile.email || member?.email,
      phone: member?.phone || profile.settings?.phone || '',
      role: profile.role || member?.role || 'Employee',
      permissions: member?.permissions ?? null,
      team_member_id: member?.id || profile.id,
      hourly_rate: Number(member?.hourly_rate || profile.settings?.hourly_rate) || 500,
      status: member?.status || 'active',
      joined: member?.joined || profile.updated_at?.split('T')[0],
      projects: member?.projects || 0,
      source: 'profiles',
      avatar_url: profile.settings?.avatar_url || '',
    }
  })
  return [...staff, ...unlinked.map(member => ({ ...member, hourly_rate: Number(member.hourly_rate) || 500 }))]
}
