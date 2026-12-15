import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { decrypt } from '@/lib/crypto-helper'
import { loadWorkspaceCommSettings, cleanMetaAccessToken } from '@/lib/comm-settings'
import { loadLatestCompanySettings } from '@/lib/settings-security'
import { getStaffPermissions, serverHasPermission } from '@/lib/server-permissions'
import {smtpRelay} from '@/lib/workspace-smtp'

let supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
if (supabaseUrl && !supabaseUrl.startsWith('http://') && !supabaseUrl.startsWith('https://')) {
  supabaseUrl = `https://${supabaseUrl}.supabase.co`
}
const supabase = supabaseUrl && supabaseServiceKey ? createClient(supabaseUrl, supabaseServiceKey) : null

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { channel, provider, credentials } = body

    const authHeader = request.headers.get('authorization')
    const token = authHeader?.replace('Bearer ', '')

    let userId: string | undefined
    if (supabase && token) {
      const { data: { user }, error: authError } = await supabase.auth.getUser(token)
      if (authError || !user) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
      }
      const { permissions } = await getStaffPermissions(supabase, user.id, user.email || '')
      if (!serverHasPermission(permissions, 'settings', 'update')) {
        return NextResponse.json({ error: 'Forbidden: Settings update permission required' }, { status: 403 })
      }
      userId = user?.id
    } else {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    const existingComm = await loadWorkspaceCommSettings(supabase, userId)

    const isMaskedValue = (val: string) => {
      if (!val) return false
      return /^[•\*]+$/.test(val)
    }

    // Helper to resolve credential (from input or decrypted from database if masked)
    const getCredValue = (val: string, field: string) => {
      if (isMaskedValue(val)) {
        const encrypted = existingComm[field] || ''
        return decrypt(encrypted)
      }
      return val || ''
    }

    if (channel === 'email') {
      if (provider === 'smtp') {
        if(isMaskedValue(credentials.smtpPass) && (credentials.smtpHost!==existingComm.smtpHost || credentials.smtpUser!==existingComm.smtpUser)) {
          return NextResponse.json({success:false,error:'Re-enter the SMTP password for the changed server or account.'})
        }
        await smtpRelay(credentials,getCredValue(credentials.smtpPass,'smtpPass'))
        return NextResponse.json({success:true,message:'SMTP login verified over TLS. No email was sent.'})
      }

      if (provider === 'resend') {
        const key = getCredValue(credentials.resendApiKey, 'resendApiKey')
        if (!key) return NextResponse.json({ success: false, error: 'Resend API Key is required' })
        const res = await fetch('https://api.resend.com/emails', {
          headers: { Authorization: `Bearer ${key}` }
        })
        if (!res.ok) {
          return NextResponse.json({ success: false, error: 'Resend could not verify email access. Check key permissions and provider status.' })
        }
        return NextResponse.json({ success: true, message: 'Resend API Key is valid!' })
      }

      if (provider === 'sendgrid') {
        const key = getCredValue(credentials.sendgridApiKey, 'sendgridApiKey')
        if (!key) return NextResponse.json({ success: false, error: 'SendGrid API Key is required' })
        const res = await fetch('https://api.sendgrid.com/v3/scopes', {
          headers: { Authorization: `Bearer ${key}` }
        })
        if (!res.ok) {
          return NextResponse.json({ success: false, error: 'SendGrid could not verify account access. Check key permissions and provider status.' })
        }
        return NextResponse.json({ success: true, message: 'SendGrid API Key is valid!' })
      }
    }

    if (channel === 'whatsapp') {
      if (provider === 'meta') {
        const tokenVal = cleanMetaAccessToken(getCredValue(credentials.waToken, 'waToken'))
        const phoneId = String(credentials.waPhoneId || '').trim()
        if (!tokenVal || !phoneId) {
          return NextResponse.json({ success: false, error: 'Meta Token and Phone ID are required' })
        }
        const res = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(phoneId)}?fields=display_phone_number,verified_name,quality_rating`, {
          headers: { Authorization: `Bearer ${tokenVal}` }
        })
        const metaData = await res.json().catch(() => ({}))
        if (!res.ok) {
          return NextResponse.json({ success: false, error: metaData.error?.message || 'Invalid Meta credentials' })
        }
        const phoneLabel = metaData.display_phone_number ? ` (${metaData.verified_name || 'WhatsApp'} • ${metaData.display_phone_number})` : ''
        return NextResponse.json({ success: true, message: `Meta WhatsApp credentials are valid!${phoneLabel}` })
      }

      if (provider === 'twilio') {
        const sid = credentials.twilioWaSid || ''
        const tokenVal = getCredValue(credentials.twilioWaToken, 'twilioWaToken')
        if (!sid || !tokenVal) {
          return NextResponse.json({ success: false, error: 'Twilio SID and Auth Token are required' })
        }
        const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}.json`, {
          headers: {
            Authorization: 'Basic ' + Buffer.from(sid + ':' + tokenVal).toString('base64')
          }
        })
        if (!res.ok) {
          return NextResponse.json({ success: false, error: 'Invalid Twilio credentials' })
        }
        return NextResponse.json({ success: true, message: 'Twilio WhatsApp configuration is valid!' })
      }
    }

    if (channel === 'sms') {
      if (provider === 'twilio') {
        const sid = credentials.twilioAccountSid || ''
        const tokenVal = getCredValue(credentials.twilioAuthToken, 'twilioAuthToken')
        if (!sid || !tokenVal) {
          return NextResponse.json({ success: false, error: 'Twilio Account SID and Auth Token are required' })
        }
        const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}.json`, {
          headers: {
            Authorization: 'Basic ' + Buffer.from(sid + ':' + tokenVal).toString('base64')
          }
        })
        if (!res.ok) {
          return NextResponse.json({ success: false, error: 'Invalid Twilio credentials' })
        }
        return NextResponse.json({ success: true, message: 'Twilio SMS credentials are valid!' })
      }

      if (provider === 'msg91') {
        const key = getCredValue(credentials.msg91Authkey, 'msg91Authkey')
        if (!key) return NextResponse.json({ success: false, error: 'MSG91 Authkey is required' })
        const res=await fetch('https://control.msg91.com/api/balance.php?type=4',{headers:{authkey:key},cache:'no-store'})
        const balance=(await res.text()).trim()
        if(!res.ok || !/^\d+(\.\d+)?$/.test(balance)) return NextResponse.json({success:false,error:'Could not verify MSG91 SMS balance. Check the API key and permissions.'})
        return NextResponse.json({ success: true, message: 'MSG91 credentials are valid!' })
      }

      if (provider === 'textlocal') {
        const key = getCredValue(credentials.textlocalApiKey, 'textlocalApiKey')
        if (!key) return NextResponse.json({ success: false, error: 'TextLocal API Key is required' })
        const res = await fetch(`https://api.textlocal.in/get_balance?apiKey=${encodeURIComponent(key)}`)
        const data = await res.json().catch(() => ({}))
        if (!res.ok || data.status !== 'success') {
          return NextResponse.json({ success: false, error: data.errors?.[0]?.message || 'Invalid TextLocal API Key' })
        }
        return NextResponse.json({ success: true, message: 'TextLocal credentials are valid!' })
      }
    }

    if (channel === 'payment') {
      if (provider === 'razorpay') {
        const keyId = String(credentials?.razorpayKeyId || '').trim()
        if(!['test','live'].includes(credentials.razorpayMode) || !keyId.startsWith('rzp_'+credentials.razorpayMode+'_')) return NextResponse.json({success:false,error:'Razorpay environment and key ID do not match.'})
        let keySecret = String(credentials?.razorpaySecretKey || '').trim()
        if (isMaskedValue(keySecret)) {
          const { data: settingsRow } = await loadLatestCompanySettings(supabase)
          const encryptedSecret = settingsRow?.payment?.razorpaySecretKey || ''
          keySecret = encryptedSecret ? String(decrypt(encryptedSecret) || '').trim() : ''
        }

        if (!keyId || !keySecret) {
          return NextResponse.json({ success: false, error: 'Razorpay Key ID and Secret Key are required' })
        }

        const rzpRes = await fetch('https://api.razorpay.com/v1/orders?count=1', {
          headers: {
            Authorization: 'Basic ' + Buffer.from(`${keyId}:${keySecret}`).toString('base64')
          }
        })
        const rzpData = await rzpRes.json().catch(() => ({}))
        if (!rzpRes.ok) {
          return NextResponse.json({
            success: false,
            error: rzpData?.error?.description || 'Invalid Razorpay Key ID or Secret Key'
          })
        }
        const modeLabel = keyId.startsWith('rzp_live_') ? 'Live Mode' : 'Test Mode'
        return NextResponse.json({ success: true, message: `Razorpay credentials verified (${modeLabel})!` })
      }
    }

    return NextResponse.json({ success: false, error: 'Unsupported provider or channel' })
  } catch (err: any) {
    console.error('[TEST CONNECTION API]', err)
    return NextResponse.json({ success: false, error: err.message || 'Connection test failed' })
  }
}
