import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { decrypt } from '@/lib/crypto-helper'
import {
  isMaskedValue,
  loadLatestCompanySettings,
  SENSITIVE_FIELDS,
  type SensitiveSection
} from '@/lib/settings-security'
import { getStaffPermissions, serverHasPermission } from '@/lib/server-permissions'

let supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
if (supabaseUrl && !supabaseUrl.startsWith('http://') && !supabaseUrl.startsWith('https://')) {
  supabaseUrl = `https://${supabaseUrl}.supabase.co`
}
const supabase = supabaseUrl && supabaseServiceKey ? createClient(supabaseUrl, supabaseServiceKey) : null

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate'
}

export async function POST(request: NextRequest) {
  try {
    const authHeader = request.headers.get('authorization')
    const token = authHeader?.replace(/^Bearer\s+/i, '').trim()

    if (!supabase || !token) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401, headers: NO_STORE_HEADERS })
    }

    const { data: { user }, error: authError } = await supabase.auth.getUser(token)
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: NO_STORE_HEADERS })
    }

    const { permissions } = await getStaffPermissions(supabase, user.id, user.email || '')
    if (!serverHasPermission(permissions, 'settings', 'manage')) {
      return NextResponse.json({ error: 'Forbidden: Settings manage permission required' }, { status: 403, headers: NO_STORE_HEADERS })
    }

    const body = await request.json().catch(() => ({}))
    const section = body?.section as SensitiveSection
    const field = typeof body?.field === 'string' ? body.field : ''

    if (!section || !(section in SENSITIVE_FIELDS)) {
      return NextResponse.json({ error: 'Invalid settings section' }, { status: 400, headers: NO_STORE_HEADERS })
    }

    if (section === 'ai') {
      return NextResponse.json({ error: 'AI provider keys can be replaced but not revealed.' }, { status: 403, headers: NO_STORE_HEADERS })
    }

    const allowedFields = SENSITIVE_FIELDS[section] as readonly string[]
    if (!allowedFields.includes(field)) {
      return NextResponse.json({ error: 'Invalid credential field' }, { status: 400, headers: NO_STORE_HEADERS })
    }

    const { data, error } = await loadLatestCompanySettings(supabase)
    if (error) {
      return NextResponse.json({ error: error.message || 'Failed to read settings' }, { status: 500, headers: NO_STORE_HEADERS })
    }

    const rawStored = data?.[section]?.[field]
    if (!rawStored || isMaskedValue(rawStored)) {
      return NextResponse.json({ ok: true, value: '' }, { headers: NO_STORE_HEADERS })
    }

    const decrypted = decrypt(String(rawStored))
    if (!decrypted) {
      return NextResponse.json(
        { error: 'Stored credential could not be decrypted. Please re-enter and save it.' },
        { status: 422, headers: NO_STORE_HEADERS }
      )
    }

    return NextResponse.json(
      { ok: true, value: decrypted },
      { headers: NO_STORE_HEADERS }
    )
  } catch (err: any) {
    console.error('[Settings Reveal API Error]', err)
    return NextResponse.json({ error: err?.message || 'Internal Server Error' }, { status: 500, headers: NO_STORE_HEADERS })
  }
}
