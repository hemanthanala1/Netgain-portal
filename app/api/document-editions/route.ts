import {randomUUID} from 'node:crypto'
import {NextRequest,NextResponse} from 'next/server'
import {authenticateStaffRequest,supabaseAdmin} from '@/lib/ads/server-guard'
import {buildPdfPayload} from '@/lib/pdf-payload-builder'
import {generatePdfBuffer,resolvePdfTemplate} from '@/lib/pdf-generator-server'
import {EDITION_BUCKET,EDITION_TYPES,recordEdition,isEditionId} from '@/lib/document-edition'
import {editionObjectPath} from '@/lib/document-edition-path'

export const dynamic='force-dynamic'
export async function POST(request:NextRequest) {
  const auth=await authenticateStaffRequest(request,'documents:update')
  if(!auth.user) return auth.errorResponse!
  if(!['Founder','Admin'].includes(auth.user.role)) return NextResponse.json({error:'Only a founder or admin can publish documents.'},{status:403})
  if(!supabaseAdmin) return NextResponse.json({error:'Publishing is unavailable.'},{status:503})
  const body=await request.json().catch(()=>null)
  const type=body?.type, id=body?.id
  if(typeof type!=='string'||!Object.hasOwn(EDITION_TYPES,type)||typeof id!=='string'||!id||id.length>128) {
    return NextResponse.json({error:'Choose a valid document.'},{status:400})
  }
  try{
    const table=EDITION_TYPES[type]
    const {data:doc,error}=await supabaseAdmin.from(table).select('*').eq('id',id).maybeSingle()
    if(error||!doc) return NextResponse.json({error:'Document unavailable.'},{status:404})
    const date=new Date().toISOString(),editionId=randomUUID()
    const history: {edition?:{id?:string}}[]=Array.isArray(doc.history)?doc.history:[]
    const previousEdition=history.some(item=>isEditionId(item?.edition?.id))
    const version=(doc.published_at||previousEdition||Number(doc.published_version)>1)?(Number(doc.published_version)||1)+1:1
    // Pin the chosen default for this edition, including drafts saved before the catalogue changed.
    const template=await resolvePdfTemplate(type,doc.template_id||'default')
    const updates={
      template_id:template.id,
      published:true,published_by:auth.user.email,published_at:date,visibility_status:'visible',
      viewed_at:null,downloaded_at:null,published_version:version,
      history:recordEdition([
        ...history,
        ...(doc.viewed_at?[{date:doc.viewed_at,action:'PDF opened on previous publication'}]:[]),
        ...(doc.downloaded_at?[{date:doc.downloaded_at,action:'PDF download served on previous publication'}]:[]),
      ],editionId,date,version),
    }
    const payload=await buildPdfPayload(type,{...doc,...updates},supabaseAdmin)
    const {buffer}=await generatePdfBuffer(payload,supabaseAdmin,template)
    if(!buffer.length||buffer.length>4194304) return NextResponse.json({error:'The PDF is empty or exceeds the 4 MB archive limit.'},{status:422})
    const path=editionObjectPath(type,id,editionId)
    const store=supabaseAdmin.storage.from(EDITION_BUCKET)
    const upload=await store.upload(path,buffer,{contentType:'application/pdf',upsert:false})
    if(upload.error) {
      console.error('PDF edition upload failed', upload.error.message)
      return NextResponse.json({error:'The PDF archive is unavailable. Nothing was published.'},{status:503})
    }
    let update=supabaseAdmin.from(table).update(updates).eq('id',id)
    update=doc.published_at?update.eq('published_at',doc.published_at):update.is('published_at',null)
    update=doc.history==null?update.is('history',null):update.eq('history',JSON.stringify(doc.history))
    const saved=await update.select('id').maybeSingle()
    if(saved.error||!saved.data) {
      await store.remove([path]).catch(()=>null)
      return NextResponse.json({error:'The document changed before publication. Reload it and try again.'},{status:409})
    }
    return NextResponse.json({updates},{headers:{'Cache-Control':'private, no-store'}})
  }catch(e){
    console.error('PDF edition publication failed',e)
    return NextResponse.json({error:'Could not publish a saved PDF. Try again.'},{status:500})
  }
}
