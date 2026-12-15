import {authenticateStaffRequest} from '@/lib/ads/server-guard'
import {getGoogleOAuthAppUrl} from '@/lib/google-oauth-config'
import {randomUUID,createHmac} from 'node:crypto'
import {NextRequest,NextResponse} from 'next/server'
export const dynamic='force-dynamic'

export async function GET(request:NextRequest) {
  const auth=await authenticateStaffRequest(request,'settings:update')
  if(!auth.user) return auth.errorResponse!
  const secret=process.env.GOOGLE_CLIENT_SECRET
  const client_id=process.env.GOOGLE_CLIENT_ID
  if(!secret || !client_id) return NextResponse.json({error:'Google Calendar OAuth is not configured.'},{status:503})
  const app=getGoogleOAuthAppUrl(request.nextUrl.origin)
  const redirect_uri=app+'/api/google/callback'
  const state=randomUUID()
  const bound=[state,auth.user.id,Date.now()+600000].join('.')
  const mac=createHmac('sha256',secret).update(bound).digest('hex')
  const scope=['https://www.googleapis.com/auth/calendar.events','https://www.googleapis.com/auth/userinfo.email','https://www.googleapis.com/auth/userinfo.profile'].join(' ')
  const url='https://accounts.google.com/o/oauth2/v2/auth?'+new URLSearchParams({
    response_type:'code',client_id,redirect_uri,scope,access_type:'offline',prompt:'select_account consent',state
  })
  const res=NextResponse.json({url},{headers:{'Cache-Control':'no-store'}})
  res.cookies.set('calendar_link',bound+'.'+mac,{path:'/api/google/callback',httpOnly:true,sameSite:'lax',secure:app.startsWith('https:'),maxAge:600})
  return res
}
