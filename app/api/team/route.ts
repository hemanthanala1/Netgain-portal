import { NextRequest, NextResponse } from 'next/server'
import { authenticateStaffRequest, supabaseAdmin } from '@/lib/ads/server-guard'
import { employeeDirectory } from '@/lib/team-directory'

const headers = { 'Cache-Control': 'private, no-store' }

// Read all pages so a client beyond the database response limit cannot slip into the list.
async function rows<T>(table: string, fields: string) {
  const result: T[] = []
  const size = 500
  for (;;) {
    const { data, error, count } = await supabaseAdmin!.from(table).select(fields, { count: 'exact' })
      .order('id').range(result.length, result.length + size - 1)
    if (error || !data || count === null) throw new Error('Directory unavailable')
    result.push(...(data as unknown as T[]))
    if (result.length >= count) return result
    if (!data.length) throw new Error('Directory incomplete')
  }
}

export async function GET(request: NextRequest) {
  const forProjects = request.nextUrl?.searchParams.get('scope') === 'projects'
  const { user, errorResponse } = await authenticateStaffRequest(request, forProjects ? 'projects:read' : 'team:read')
  if (!user) return errorResponse!
  try {
    // Staff with Team access may have no CRM permission. Keep the client identity
    // lookup on the server and only return the filtered employee fields.
    type Sources = Parameters<typeof employeeDirectory>
    const [profiles, members, accounts] = await Promise.all([
      rows<Sources[0][number]>('profiles', 'id,email,full_name,role,updated_at,settings'),
      rows<Sources[1][number]>('team_members', 'id,profile_id,name,email,phone,role,permissions,hourly_rate,status,joined,projects,created_at'),
      rows<Sources[2][number]>('client_accounts', 'id,auth_user_id,email'),
    ])
    profiles.sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''))
    const team = employeeDirectory(profiles, members, accounts)
    if (forProjects) {
      const memberIds = new Set(members.map(member => member.id))
      return NextResponse.json({ team: team.map(member => ({
        id: member.id, name: member.name, role: member.role, hourly_rate: member.hourly_rate,
        team_member_id: 'team_member_id' in member
          ? (memberIds.has(member.team_member_id) ? member.team_member_id : null)
          : member.id,
      })) }, { headers })
    }
    return NextResponse.json({ team }, { headers })
  } catch {
    return NextResponse.json({ error: 'Unable to load employees. Please try again.' }, { status: 503, headers })
  }
}
