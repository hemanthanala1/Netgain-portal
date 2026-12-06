import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

export async function POST(request: NextRequest) {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
  if (!token) {
    return NextResponse.json({ error: 'Unauthorized: Missing session token' }, { status: 401 })
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!supabaseUrl || !serviceRoleKey || serviceRoleKey === 'your_supabase_service_role_key') {
    return NextResponse.json({ error: 'Supabase admin client is not configured' }, { status: 500 })
  }

  let memberId: string
  let permissions: string[]
  try {
    const body = await request.json()
    memberId = typeof body.memberId === 'string' ? body.memberId.trim() : ''
    permissions = body.permissions
    if (!memberId || !Array.isArray(permissions) || !permissions.every((permission: unknown) => typeof permission === 'string')) {
      return NextResponse.json({ error: 'A member ID and valid permission list are required' }, { status: 400 })
    }
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON' }, { status: 400 })
  }

  const parsedUrl = supabaseUrl.includes('//') ? supabaseUrl : `https://${supabaseUrl}.supabase.co`
  const supabaseAdmin = createClient(parsedUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  })

  const { data: { user: requester }, error: authError } = await supabaseAdmin.auth.getUser(token)
  if (authError || !requester) {
    return NextResponse.json({ error: 'Unauthorized: Invalid session token' }, { status: 401 })
  }

  const { data: requesterProfile, error: requesterProfileError } = await supabaseAdmin
    .from('profiles')
    .select('role')
    .eq('id', requester.id)
    .maybeSingle()
  if (requesterProfileError) {
    return NextResponse.json({ error: 'Unable to verify requester role' }, { status: 500 })
  }

  let requesterRole = requesterProfile?.role
  if (!requesterRole) {
    const { data: requesterMember, error: requesterMemberError } = await supabaseAdmin
      .from('team_members')
      .select('role')
      .eq('email', requester.email || '')
      .maybeSingle()
    if (requesterMemberError) {
      return NextResponse.json({ error: 'Unable to verify requester role' }, { status: 500 })
    }
    requesterRole = requesterMember?.role
  }

  if (requesterRole !== 'Founder') {
    return NextResponse.json({ error: 'Forbidden: Only the Founder can assign individual permissions' }, { status: 403 })
  }

  const { data: targetMember, error: targetError } = await supabaseAdmin
    .from('team_members')
    .select('id, name, email, role, phone, status, joined, projects')
    .eq('id', memberId)
    .maybeSingle()
  if (targetError) {
    return NextResponse.json({ error: 'Unable to load the selected team member' }, { status: 500 })
  }

  let member = targetMember
  if (!member) {
    const { data: profile, error: profileError } = await supabaseAdmin
      .from('profiles')
      .select('id, full_name, email, role')
      .eq('id', memberId)
      .maybeSingle()
    if (profileError) {
      return NextResponse.json({ error: 'Unable to load the selected team member' }, { status: 500 })
    }
    if (!profile?.email) {
      return NextResponse.json({ error: 'The selected account is not a team member' }, { status: 404 })
    }
    member = {
      id: profile.id,
      name: profile.full_name || profile.email.split('@')[0],
      email: profile.email,
      role: profile.role || 'Employee',
      phone: '',
      status: 'active',
      joined: new Date().toISOString().slice(0, 10),
      projects: 0
    }
  }

  const { error: saveError } = await supabaseAdmin
    .from('team_members')
    .upsert({ ...member, permissions }, { onConflict: 'id' })
  if (saveError) {
    return NextResponse.json({ error: `Could not save member permissions: ${saveError.message}` }, { status: 500 })
  }

  return NextResponse.json({ success: true })
}
