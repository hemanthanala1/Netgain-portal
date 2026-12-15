import {NextResponse} from 'next/server'
import {supabaseAdmin} from '@/lib/ads/server-guard'
import {validCronAuthorization} from '@/lib/meeting-webhook-auth'
import {safeSettings} from '@/lib/workspace-settings'

export const dynamic='force-dynamic'
export async function GET(request:Request) {
  if(!validCronAuthorization(request.headers.get('authorization'),process.env.CRON_SECRET))
    return NextResponse.json({error:'Unauthorized'},{status:401})
  const db=supabaseAdmin
  if(!db) return NextResponse.json({error:'Storage unavailable'},{status:503})
  try {
    const {data,error}=await db.from('company_settings').select('*').order('updated_at',{ascending:false}).limit(1).maybeSingle()
    if(error) throw error
    const frequency=data?.company?.backupFrequency
    const now=new Date()
    if(frequency!=='daily' && !(frequency==='weekly' && now.getUTCDay()===1)) return NextResponse.json({skipped:true})
    const bucket='netgain-settings-backups'
    const existing=await db.storage.getBucket(bucket)
    if(!existing.data) {
      const created=await db.storage.createBucket(bucket,{public:false,allowedMimeTypes:['application/json']})
      if(created.error) throw created.error
    } else if(existing.data.public) throw Error('A private bucket is required')
    const filename=now.toISOString().slice(0,10)+'.json'
    const saved=await db.storage.from(bucket).upload(filename,Buffer.from(JSON.stringify(safeSettings(data))),{contentType:'application/json',upsert:false})
    if(saved.error && !/duplicate|already exists/i.test(saved.error.message)) throw saved.error
    if(!saved.error) await db.from('system_activities').insert({user_name:'System',module:'system',action:'Saved settings backup '+filename})
    return NextResponse.json({ok:true})
  } catch {
    return NextResponse.json({error:'Could not write private settings backup.'},{status:500})
  }
}
