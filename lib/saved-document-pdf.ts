import { buildPdfPayload } from '@/lib/pdf-payload-builder'
import { generatePdfBuffer, resolvePdfTemplate } from '@/lib/pdf-generator-server'
import { createHash } from "node:crypto"
import { cachedPdf } from "@/lib/pdf-render-cache"
import { editionObjectPath } from '@/lib/document-edition-path'
import type { SupabaseClient } from '@supabase/supabase-js'
import { EDITION_TYPES, EDITION_BUCKET, type DocumentEdition } from './document-edition'

// Only call after checking access to the specific document and edition.
export async function loadSavedPdf(
  db: SupabaseClient, type: string, id: string, docRecord: Record<string,any>,
  edition?: DocumentEdition, ifNoneMatch?: string | null,
) {
  const ref = String(docRecord.doc_id || type).replace(/[^a-zA-Z0-9_-]/g,'_')
  const filename = ref + (edition ? '-v' + edition.version : '') + '.pdf'
  const bucket = db.storage.from(EDITION_BUCKET)
  const digest = (input: unknown) => createHash('sha256').update(JSON.stringify(input)).digest('hex')
  const owner = digest([type,id])
  const frozen = Object.hasOwn(EDITION_TYPES,type) && (docRecord.published || docRecord.signed_at || docRecord.paid_at || docRecord.payment_date)
  const prepare = () => Promise.all([
    buildPdfPayload(type,docRecord,db),
    resolvePdfTemplate(type,docRecord.template_id || 'default'),
  ])
  // Stored editions bypass rendering and company lookups. Activity timestamps
  // and history entries do not change a publication's identity.
  const draft = !edition && !frozen ? await prepare() : null
  const revision = edition ? edition.id : draft ? digest(['v4',...draft]) : digest([
    docRecord.published_at,docRecord.published_version,docRecord.signed_at,docRecord.paid_at,
    docRecord.payment_date,docRecord.status,docRecord.version,docRecord.template_id,
  ])
  const tag = '"' + owner + '-' + revision + '"'
  const headers = {'Cache-Control':'private, no-store',ETag:tag}
  const reuse = ifNoneMatch === tag
  const path = edition ? editionObjectPath(type,id,edition.id)
    : Object.hasOwn(EDITION_TYPES,type) ? [type.toLowerCase(),owner,draft?'draft':'issued',revision+'.pdf'].join('/') : null
  const buffer = reuse ? null : await cachedPdf({tag},undefined,async () => {
    if (path) {
      const {data} = await bucket.download(path)
      if (data?.size) return Buffer.from(await data.arrayBuffer())
      if (edition) throw new Error('The saved PDF edition is unavailable')
    }
    const [payload,template] = draft || await prepare()
    const pdf = await generatePdfBuffer(payload,db,template)
    if (path && pdf.buffer.length > 0 && pdf.buffer.length <= 4194304) {
      const {error} = await bucket.upload(path,pdf.buffer,{contentType:'application/pdf',upsert:false})
      if (!error && draft) {
        // Only generated draft cache files are replaceable. Keep each publication.
        const folder = path.slice(0,path.lastIndexOf('/'))
        const {data:files} = await bucket.list(folder,{limit:50,sortBy:{column:'created_at',order:'desc'}})
        const obsolete = files?.slice(1).filter(file=>/^[a-f0-9]{64}\.pdf$/.test(file.name))
          .map(file=>folder+'/'+file.name).filter(file=>file!==path)
        if (obsolete?.length) await bucket.remove(obsolete)
      }
      if (error && !/already exists|duplicate/i.test(error.message)) console.warn('PDF cache write failed',error.message)
    }
    return pdf.buffer
  })
  return {buffer, filename, headers, reuse}
}
