import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import fs from 'fs'
import { encrypt } from '@/lib/crypto-helper'
import { invalidateServerCache } from '@/lib/server-cache'
import { getStaffPermissions, serverHasPermission } from '@/lib/server-permissions'
import {
  isMaskedValue,
  maskSensitiveData,
  normalizeCommObject,
  normalizePaymentObject,
  readLocalSettingsJson,
  SENSITIVE_FIELDS,
  SETTINGS_PATH
} from '@/lib/settings-security'

// Initialize Supabase client (service role for server-side operations)
let supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
// Normalize URL: handle bare project ref IDs
if (supabaseUrl && !supabaseUrl.startsWith('http://') && !supabaseUrl.startsWith('https://')) {
  supabaseUrl = `https://${supabaseUrl}.supabase.co`
}
const supabase = supabaseUrl && supabaseServiceKey ? createClient(supabaseUrl, supabaseServiceKey) : null

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate'
}

function buildPublicClientSettings(source: Record<string, any>) {
  return {
    company: source.company || {},
    payment: {
      razorpayEnabled: Boolean(source.payment?.razorpayEnabled),
      razorpayMode: source.payment?.razorpayMode || 'test',
      razorpayKeyId: String(source.payment?.razorpayKeyId || '').trim(),
      currency: String(source.payment?.currency || 'INR').trim().toUpperCase() || 'INR'
    },
    storage: source.storage || {},
    updatedAt: source.updated_at || source.updatedAt || null
  }
}

function processSensitiveSection(
  fields: readonly string[],
  incoming: Record<string, any> | undefined,
  existing: Record<string, any>
): Record<string, any> {
  const merged = { ...(existing || {}), ...(incoming || {}) }
  if (!incoming) return merged
  fields.forEach((field) => {
    const val = incoming[field]
    if (isMaskedValue(val)) {
      merged[field] = existing?.[field] || ''
    } else if (val) {
      const rawSecret = field === 'waToken'
        ? String(val).replace(/^Bearer\s+/i, '').trim()
        : String(val).trim()
      merged[field] = encrypt(rawSecret)
    } else if (val === '') {
      merged[field] = ''
    }
  })
  return merged
}

// GET — load settings
export async function GET(request: NextRequest) {
  try {
    const authHeader = request.headers.get('authorization')
    const token = authHeader?.replace(/^Bearer\s+/i, '').trim()
    const isClientHeader = request.headers.get('x-portal-client') === '1' || Boolean(token && token.startsWith('client:'))

    if (supabase && token && !isClientHeader) {
      const { data: { user }, error: authError } = await supabase.auth.getUser(token)

      if (authError || !user) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: NO_STORE_HEADERS })
      }

      const { permissions } = await getStaffPermissions(supabase, user.id, user.email || '')
      const canReadSettings = serverHasPermission(permissions, 'settings', 'read')
      const canReadCommunications = serverHasPermission(permissions, 'communications', 'read')
      if (!canReadSettings && !canReadCommunications) {
        return NextResponse.json({ error: 'Forbidden: Settings read permission required' }, { status: 403, headers: NO_STORE_HEADERS })
      }

      let { data, error } = await supabase
        .from('company_settings')
        .select('*')
        .eq('user_id', user.id)
        .maybeSingle()

      if ((!data || error?.code === 'PGRST116') && !error) {
        const latestRes = await supabase
          .from('company_settings')
          .select('*')
          .order('updated_at', { ascending: false })
          .limit(1)
          .maybeSingle()
        if (latestRes.data) {
          data = latestRes.data
        }
      }

      if (error && error.code !== 'PGRST116') {
        console.error('Supabase fetch error:', error)
        return NextResponse.json({ error: error.message }, { status: 500, headers: NO_STORE_HEADERS })
      }

      if (data) {
        const masked = maskSensitiveData(data.comm || {}, data.ai || {}, data.payment || {})
        if (!canReadSettings) {
          return NextResponse.json({
            comm: { ...data.comm, ...masked.comm }
          }, { headers: NO_STORE_HEADERS })
        }
        return NextResponse.json({
          company: data.company,
          founder: data.founder,
          bank: data.bank,
          comm: { ...data.comm, ...masked.comm },
          ai: { ...data.ai, ...masked.ai },
          payment: { ...data.payment, ...masked.payment },
          docs: data.docs,
          storage: data.storage || {},
          isGoogleConnected: !!(data.comm?.googleRefreshToken || data.comm?.googleAccessToken || (data as any).google_oauth),
          googleEmail: data.comm?.googleEmail || null,
          updatedAt: data.updated_at
        }, { headers: NO_STORE_HEADERS })
      }
    }

    if (supabase) {
      const { data, error } = await supabase
        .from('company_settings')
        .select('company, payment, storage, updated_at')
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle()

      if (error && error.code !== 'PGRST116') {
        console.error('Supabase public settings fetch error:', error)
        return NextResponse.json({ error: error.message }, { status: 500, headers: NO_STORE_HEADERS })
      }

      if (data) {
        return NextResponse.json(buildPublicClientSettings(data), { headers: NO_STORE_HEADERS })
      }
    }

    // Fallback: load safe public/client subset from local JSON mirror when available
    const parsed = readLocalSettingsJson()
    if (parsed) {
      return NextResponse.json(buildPublicClientSettings(parsed), { headers: NO_STORE_HEADERS })
    }

    return NextResponse.json({}, { headers: NO_STORE_HEADERS })
  } catch (err: any) {
    console.error('Settings GET error:', err)
    return NextResponse.json({ error: err.message }, { status: 500, headers: NO_STORE_HEADERS })
  }
}

// POST — save settings
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { company, founder, bank, comm, ai, docs, payment, storage } = body

    const authHeader = request.headers.get('authorization')
    const token = authHeader?.replace('Bearer ', '')

    if (supabase && !token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    let existingComm: any = {}
    let existingAi: any = {}
    let existingPayment: any = {}

    if (supabase && token) {
      const { data: { user }, error: authError } = await supabase.auth.getUser(token)

      if (authError || !user) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
      }

      const { permissions } = await getStaffPermissions(supabase, user.id, user.email || '')
      if (!serverHasPermission(permissions, 'settings', 'update')) {
        return NextResponse.json({ error: 'Forbidden: Settings update permission required' }, { status: 403 })
      }

      let { data: existingData } = await supabase
        .from('company_settings')
        .select('comm, ai, payment')
        .eq('user_id', user.id)
        .maybeSingle()

      if (!existingData) {
        const { data: latestRow } = await supabase
          .from('company_settings')
          .select('comm, ai, payment')
          .order('updated_at', { ascending: false })
          .limit(1)
          .maybeSingle()
        if (latestRow) {
          existingData = latestRow
        }
      }

      let localMirror: any = {}
      if (fs.existsSync(SETTINGS_PATH)) {
        try {
          localMirror = JSON.parse(fs.readFileSync(SETTINGS_PATH, 'utf-8'))
        } catch (_) {}
      }

      existingComm = { ...(localMirror.comm || {}), ...(existingData?.comm || {}) }
      existingAi = { ...(localMirror.ai || {}), ...(existingData?.ai || {}) }
      existingPayment = { ...(localMirror.payment || {}), ...(existingData?.payment || {}) }

      const processedComm = processSensitiveSection(
        SENSITIVE_FIELDS.comm,
        normalizeCommObject(comm || {}),
        existingComm
      )
      const processedAi = processSensitiveSection(SENSITIVE_FIELDS.ai, ai, existingAi)
      const processedPayment = processSensitiveSection(
        SENSITIVE_FIELDS.payment,
        normalizePaymentObject(payment),
        existingPayment
      )

      const { error } = await supabase
        .from('company_settings')
        .upsert({
          user_id: user.id,
          company: company || {},
          founder: founder || {},
          bank: bank || {},
          comm: processedComm,
          ai: processedAi,
          payment: processedPayment,
          docs: docs || {},
          storage: storage || {},
          updated_at: new Date().toISOString()
        }, { onConflict: 'user_id' })

      if (error) {
        console.error('Supabase upsert error:', error)
        return NextResponse.json({ error: error.message }, { status: 500 })
      }
      await invalidateServerCache('portal:company_settings')

      // Sync founder details
      if (founder) {
        try {
          const { data: founderProfile } = await supabase
            .from('profiles')
            .select('id, settings')
            .eq('role', 'Founder')
            .maybeSingle()

          if (founderProfile) {
            const currentSettings = founderProfile.settings || {}

            await supabase
              .from('profiles')
              .update({
                full_name: founder.name,
                email: founder.email,
                settings: {
                  ...currentSettings,
                  phone: founder.phone
                },
                updated_at: new Date().toISOString()
              })
              .eq('id', founderProfile.id)

            await supabase
              .from('team_members')
              .update({
                name: founder.name,
                phone: founder.phone
              })
              .eq('email', founder.email)
          }
        } catch (syncErr) {
          console.error('Error syncing founder settings:', syncErr)
        }
      }

      // Mirror to local file (with encrypted credentials so local operations stay secure)
      const savedAt = new Date().toISOString()
      try {
        const mirror = { 
          company: company || {}, 
          founder: founder || {}, 
          bank: bank || {}, 
          comm: processedComm, 
          ai: processedAi, 
          payment: processedPayment,
          docs: docs || {}, 
          storage: storage || {},
          updatedAt: savedAt 
        }
        if (process.env.NODE_ENV !== 'production') fs.writeFileSync(SETTINGS_PATH, JSON.stringify(mirror, null, 2), 'utf-8')
      } catch (mirrorErr) {
        console.warn('Could not mirror settings to local file:', mirrorErr)
      }

      const masked = maskSensitiveData(processedComm, processedAi, processedPayment)
      return NextResponse.json({
        ok: true,
        source: 'supabase',
        company: company || {},
        founder: founder || {},
        bank: bank || {},
        comm: { ...processedComm, ...masked.comm },
        ai: { ...processedAi, ...masked.ai },
        payment: { ...processedPayment, ...masked.payment },
        docs: docs || {},
        storage: storage || {},
        isGoogleConnected: !!(processedComm?.googleRefreshToken || processedComm?.googleAccessToken),
        googleEmail: processedComm?.googleEmail || null,
        updatedAt: savedAt,
      })
    }

    if (process.env.NODE_ENV === 'production') return NextResponse.json({ error: 'Durable settings storage is required' }, { status: 503 })
    // Fallback: save to local JSON file
    let existing: any = {}
    if (fs.existsSync(SETTINGS_PATH)) {
      try {
        existing = JSON.parse(fs.readFileSync(SETTINGS_PATH, 'utf-8'))
        existingComm = existing.comm || {}
        existingAi = existing.ai || {}
        existingPayment = existing.payment || {}
      } catch (_) {}
    }

    const processedComm = processSensitiveSection(
      SENSITIVE_FIELDS.comm,
      normalizeCommObject(comm || {}),
      existingComm
    )
    const processedAi = processSensitiveSection(SENSITIVE_FIELDS.ai, ai, existingAi)
    const processedPayment = processSensitiveSection(
      SENSITIVE_FIELDS.payment,
      normalizePaymentObject(payment),
      existingPayment
    )

    const savedAt = new Date().toISOString()
    const merged = { 
      ...existing, 
      company, 
      founder, 
      bank, 
      comm: processedComm, 
      ai: processedAi, 
      payment: processedPayment,
      docs, 
      storage: storage || {},
      updatedAt: savedAt 
    }
    fs.writeFileSync(SETTINGS_PATH, JSON.stringify(merged, null, 2), 'utf-8')
    const maskedLocal = maskSensitiveData(processedComm, processedAi, processedPayment)
    return NextResponse.json({
      ok: true,
      source: 'local',
      company: company || {},
      founder: founder || {},
      bank: bank || {},
      comm: { ...processedComm, ...maskedLocal.comm },
      ai: { ...processedAi, ...maskedLocal.ai },
      payment: { ...processedPayment, ...maskedLocal.payment },
      docs: docs || {},
      storage: storage || {},
      isGoogleConnected: !!(processedComm?.googleRefreshToken || processedComm?.googleAccessToken),
      googleEmail: processedComm?.googleEmail || null,
      updatedAt: savedAt,
    })
  } catch (err: any) {
    console.error('Settings POST error:', err)
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
