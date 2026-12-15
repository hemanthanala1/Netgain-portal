import {staffPasswordError} from '@/lib/workspace-settings'
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

export async function POST(request: NextRequest) {
  const authHeader = request.headers.get('authorization')
  const token = authHeader?.replace(/^Bearer\s+/i, '')
  if (!token) {
    return NextResponse.json({ error: 'Unauthorized: Missing session token' }, { status: 401 })
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!supabaseUrl || !serviceRoleKey || serviceRoleKey === 'your_supabase_service_role_key') {
    return NextResponse.json({ error: 'Supabase admin client is not configured' }, { status: 500 })
  }

  let targetUserId: string
  let password: string
  try {
    const body = await request.json()
    targetUserId = typeof body.userId === 'string' ? body.userId.trim() : ''
    password = typeof body.password === 'string' ? body.password : ''
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON' }, { status: 400 })
  }

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(targetUserId)) {
    return NextResponse.json({ error: 'A valid team member account ID is required' }, { status: 400 })
  }
  if (password.length < 8) {
    return NextResponse.json({ error: 'Password must be at least 8 characters long' }, { status: 400 })
  }

  const parsedUrl = supabaseUrl.includes('//') ? supabaseUrl : `https://${supabaseUrl}.supabase.co`
  const supabaseAdmin = createClient(parsedUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  const { data: { user: requester }, error: authError } = await supabaseAdmin.auth.getUser(token)
  if (authError || !requester) {
    return NextResponse.json({ error: 'Unauthorized: Invalid session token' }, { status: 401 })
  }

  const { data: requesterProfile, error: profileError } = await supabaseAdmin
    .from('profiles')
    .select('role')
    .eq('id', requester.id)
    .maybeSingle()
  if (profileError) {
    return NextResponse.json({ error: 'Unable to verify requester permissions' }, { status: 500 })
  }

  const { data: teamProfile, error: teamError } = await supabaseAdmin
    .from('team_members')
    .select('role, permissions')
    .eq('email', requester.email || '')
    .maybeSingle()
  if (teamError) {
    return NextResponse.json({ error: 'Unable to verify requester permissions' }, { status: 500 })
  }
  const requesterRole = requesterProfile?.role || teamProfile?.role

  if (requesterRole !== 'Founder') {
    const { data: customRole, error: roleError } = await supabaseAdmin
      .from('custom_roles')
      .select('permissions')
      .eq('name', requesterRole || '')
      .maybeSingle()
    if (roleError) {
      return NextResponse.json({ error: 'Unable to verify requester permissions' }, { status: 500 })
    }

    const permissions = Array.isArray(teamProfile?.permissions)
      ? teamProfile.permissions
      : customRole?.permissions || []
    const canManageTeam = permissions.includes('all')
      || permissions.includes('team')
      || permissions.includes('team:update')
      || permissions.includes('team:manage')
    if (!canManageTeam) {
      return NextResponse.json({ error: 'Forbidden: Insufficient permissions to update team passwords' }, { status: 403 })
    }
  }

  const { data: targetMember, error: targetError } = await supabaseAdmin
    .from('team_members')
    .select('id')
    .eq('id', targetUserId)
    .maybeSingle()
  if (targetError) {
    return NextResponse.json({ error: 'Unable to verify the selected team member' }, { status: 500 })
  }
  if (!targetMember) {
    const { data: targetProfile, error: targetProfileError } = await supabaseAdmin
      .from('profiles')
      .select('email')
      .eq('id', targetUserId)
      .maybeSingle()
    if (targetProfileError) {
      return NextResponse.json({ error: 'Unable to verify the selected team member' }, { status: 500 })
    }
    if (!targetProfile?.email) {
      return NextResponse.json({ error: 'The selected account is not a team member' }, { status: 404 })
    }

    const { data: memberByEmail, error: memberByEmailError } = await supabaseAdmin
      .from('team_members')
      .select('id')
      .eq('email', targetProfile.email)
      .maybeSingle()
    if (memberByEmailError) {
      return NextResponse.json({ error: 'Unable to verify the selected team member' }, { status: 500 })
    }
    if (!memberByEmail) {
      return NextResponse.json({ error: 'The selected account is not a team member' }, { status: 404 })
    }
  }

  const policy=await supabaseAdmin.from('company_settings').select('company').order('updated_at',{ascending:false}).limit(1).maybeSingle()
  if(policy.error) return NextResponse.json({error:'Cannot verify password policy.'},{status:503})
  const problem=staffPasswordError(password,policy.data?.company?.passwordPolicy||'strong',false)
  if(problem) return NextResponse.json({error:problem},{status:400})

  const { error: updateError } = await supabaseAdmin.auth.admin.updateUserById(targetUserId, { password })
  if (updateError) {
    return NextResponse.json({ error: updateError.message }, { status: 400 })
  }

  return NextResponse.json({ success: true })
}
