import { after, NextRequest, NextResponse } from 'next/server'
export const dynamic = 'force-dynamic'
export const revalidate = 0
export const fetchCache = 'force-no-store'
import { createClient } from '@supabase/supabase-js'
import { buildPdfPayload } from '@/lib/pdf-payload-builder'
import { generatePdfBuffer, resolvePdfTemplate } from '@/lib/pdf-generator-server'
import { documentReadAudience, resolveDocumentToken } from '@/lib/document-access'

import { EDITION_BUCKET, currentUnsignedEdition, findEdition } from '@/lib/document-edition'
import { editionObjectPath } from '@/lib/document-edition-path'
import { recordServedDocumentPdf } from '@/lib/document-pdf-activity'

let supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
if (supabaseUrl && !supabaseUrl.startsWith('http://') && !supabaseUrl.startsWith('https://')) {
  supabaseUrl = `https://${supabaseUrl}.supabase.co`
}
const supabase = supabaseUrl && supabaseServiceKey
  ? createClient(supabaseUrl, supabaseServiceKey, {
      global: {
        fetch: (input, init) => fetch(input, { ...init, cache: 'no-store' })
      }
    })
  : null

const TABLE_MAP: Record<string, string> = {
  Quotation: 'quotations',
  Invoice: 'invoices',
  SOW: 'sows',
  Agreement: 'agreements',
  PRD: 'prds',
  Marketing: 'marketing_reports',
  Proposal: 'proposals',
  Contract: 'contracts'
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const token = searchParams.get('token')
    let id = searchParams.get('id')
    let type = searchParams.get('type') // Quotation, SOW, Agreement, PRD, Marketing, Proposal, Contract

    if (!supabase) {
      return NextResponse.json({ error: 'Supabase is not configured' }, { status: 500 })
    }

    // 1. If token is provided, resolve document ID and Type
    const tokenRecord = token ? await resolveDocumentToken(token) : undefined
    if (tokenRecord === null) {
      return NextResponse.json({ error: 'Invalid or expired secure token' }, { status: 404 })
    }
    if (tokenRecord) {
      id = tokenRecord.document_id
      type = tokenRecord.document_type
    }

    if (!id || !type) {
      return NextResponse.json({ error: 'Missing document parameters' }, { status: 400 })
    }

    // 2. Fetch the raw document record
    const tableName = TABLE_MAP[type]
    if (!tableName) {
      return NextResponse.json({ error: `Unsupported document type: ${type}` }, { status: 400 })
    }

    const { data: docRecord, error: docError } = await supabase
      .from(tableName)
      .select('*')
      .eq('id', id)
      .maybeSingle()

    if (docError || !docRecord) {
      return NextResponse.json({ error: 'Document not found' }, { status: 404 })
    }

    const audience = await documentReadAudience(request, docRecord, type, tokenRecord)
    if (!audience) {
      return NextResponse.json({ error: 'Document unavailable' }, { status: 403 })
    }

    const requestedEdition=searchParams.get('edition')
    if(requestedEdition && (audience!=='staff' || token)) return NextResponse.json({error:'PDF edition unavailable'},{status:403})
    const edition=requestedEdition ? findEdition(docRecord.history,requestedEdition) : currentUnsignedEdition(docRecord)
    if(requestedEdition&&!edition) return NextResponse.json({error:'This earlier PDF was not saved'},{status:404})
    let buffer:Buffer
    let filename:string
    if(edition){
      const path=editionObjectPath(type,id,edition.id)
      const {data,error}=await supabase.storage.from(EDITION_BUCKET).download(path)
      if(error||!data) return NextResponse.json({error:'The saved PDF edition is temporarily unavailable'},{status:503})
      buffer=Buffer.from(await data.arrayBuffer())
      const ref=String(docRecord.doc_id||type).replace(/[^a-zA-Z0-9_-]/g,'_')
      filename=`${ref}-v${edition.version}.pdf`
    }else{
      const [payload,template]=await Promise.all([
        buildPdfPayload(type,docRecord,supabase),
        resolvePdfTemplate(type,docRecord.template_id||'modern'),
      ])
      const pdf=await generatePdfBuffer(payload,supabase,template)
      buffer=pdf.buffer
      filename=pdf.filename
    }

    // 5. Stream the PDF inline for iframe previewing or as attachment when download=1
    const isDownload = searchParams.get('download') === '1'
    // Next can route HEAD through GET; it must not create activity.
    if (request.method === 'GET' && buffer.length && audience !== 'staff') {
      after(async () => {
        try {
          await recordServedDocumentPdf(supabase, tableName, docRecord, audience, isDownload)
        } catch {
          console.warn('[DOCUMENT PDF API] Could not record PDF activity')
        }
      })
    }
    return new NextResponse(buffer as any, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `${isDownload ? 'attachment' : 'inline'}; filename="${filename}"`,
        'Content-Length': String(buffer.length),
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
    })
  } catch (err: any) {
    console.error('[DOCUMENT PDF API]', err)
    return NextResponse.json(
      { error: err?.message || 'Failed to retrieve and generate document PDF' },
      { status: 500 }
    )
  }
}
