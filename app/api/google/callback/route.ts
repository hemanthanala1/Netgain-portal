import {createHmac,timingSafeEqual} from 'node:crypto'
import {getGoogleOAuthAppUrl} from '@/lib/google-oauth-config'
export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { encrypt } from '@/lib/crypto-helper'
import { invalidateServerCache } from '@/lib/server-cache'

let supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
if (supabaseUrl && !supabaseUrl.startsWith('http://') && !supabaseUrl.startsWith('https://')) {
  supabaseUrl = `https://${supabaseUrl}.supabase.co`
}
const supabase = supabaseUrl && supabaseServiceKey ? createClient(supabaseUrl, supabaseServiceKey) : null

export async function GET(request: NextRequest) {
  try {
    const code = request.nextUrl.searchParams.get('code') || ''
    const state = request.nextUrl.searchParams.get('state') || ''

    const appUrl=getGoogleOAuthAppUrl(request.nextUrl.origin)
    const [nonce,userId,until,signature]=String(request.cookies.get('calendar_link')?.value||'').split('.')
    const secret=process.env.GOOGLE_CLIENT_SECRET
    if(!supabase || !secret || !state || state!==nonce || !userId || !(Number(until)>Date.now()) || !/^[a-f0-9]{64}$/.test(signature||'') ||
       !timingSafeEqual(createHmac('sha256',secret).update([nonce,userId,until].join('.')).digest(),Buffer.from(signature,'hex')))
      return NextResponse.redirect(appUrl+'/settings?tab=comms&error=invalid_state')
    if(!code) return NextResponse.redirect(appUrl+'/settings?tab=comms&error=cancelled')
    let accessToken = ''
    let refreshToken = ''
    let expiresAt = ''
    {
      const client_id = process.env.GOOGLE_CLIENT_ID
      const client_secret = process.env.GOOGLE_CLIENT_SECRET
      const redirect_uri = appUrl+'/api/google/callback'

      const res = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: client_id || '',
          client_secret: client_secret || '',
          redirect_uri,
          grant_type: 'authorization_code'
        })
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error_description || data.error || 'Failed to exchange token')
      }

      accessToken = data.access_token
      refreshToken = data.refresh_token || '' // Might not be returned if prompt=consent was omitted
      expiresAt = new Date(Date.now() + (data.expires_in || 3600) * 1000).toISOString()
    }

    let googleEmail = ''
    if (accessToken) {
      try {
        const profileRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
          headers: { Authorization: `Bearer ${accessToken}` }
        })
        if (profileRes.ok) {
          const profile = await profileRes.json()
          if (profile.email) googleEmail = profile.email
        }
      } catch (err) {
        console.warn('Failed to fetch Google profile info:', err)
      }
    }

    if (supabase) {
      // Retrieve existing company settings to merge
      const { data: existingData, error:readError } = await supabase
        .from('company_settings')
        .select('*')
        .order('updated_at',{ascending:false}).limit(1)
        .maybeSingle()

      if(readError || !accessToken || !refreshToken) throw Error('Could not save a renewable Calendar session')
      const existingComm = existingData?.comm || {}

      // Update tokens (encrypting access and refresh tokens)
      const updatedComm = {
        ...existingComm,
        googleAccessToken: encrypt(accessToken),
        googleConnectedAt: new Date().toISOString(),
        googleTokenExpiresAt: expiresAt,
        googleEmail
      }

      if (refreshToken) {
        updatedComm.googleRefreshToken = encrypt(refreshToken)
      }

      // Upsert into company_settings
      const { error: upsertError } = await supabase
        .from('company_settings')
        .upsert({
          user_id: existingData?.user_id||userId,
          comm: updatedComm,
          updated_at: new Date().toISOString()
        }, { onConflict: 'user_id' })

      if (upsertError) {
        throw new Error('Database upsert failed: ' + upsertError.message)
      }
      await invalidateServerCache('portal:company_settings')
    }

    // Redirect user back to the settings page with success flash
    const settingsUrl = `${appUrl}/settings?tab=comms&connected=google`
    const response=NextResponse.redirect(settingsUrl)
    response.cookies.set('calendar_link','',{path:'/api/google/callback',maxAge:0})
    return response
  } catch (err: any) {
    console.error('Google OAuth callback error:', err)
    return NextResponse.redirect(request.nextUrl.origin+'/settings?tab=comms&error=calendar_failed')
  }
}
