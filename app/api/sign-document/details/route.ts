import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ads/server-guard'
import { DOCUMENT_TABLES, isClientVisibleDocument, resolveDocumentToken } from '@/lib/document-access'
import { clientDocumentFields } from '@/lib/client-document-fields'

export async function GET(request: NextRequest) {
  const link = await resolveDocumentToken(request.nextUrl.searchParams.get('token'))
  if (!link || !DOCUMENT_TABLES[link.document_type]) return NextResponse.json({ error: 'This signing link is invalid or expired.' }, { status: 410 })
  const { data: document, error } = await supabaseAdmin!.from(DOCUMENT_TABLES[link.document_type])
    .select('*').eq('id', link.document_id).maybeSingle()
  if (error || !isClientVisibleDocument(document)) return NextResponse.json({ error: 'This document is no longer available.' }, { status: 404 })
  const { data: signature } = await supabaseAdmin!.from('document_signatures')
    .select('verification_id,created_at,browser,operating_system,ip_address,client_name,signature_type,signature_text,signature_font,signature_image')
    .eq('document_id', link.document_id).eq('document_type', link.document_type).order('created_at', { ascending: false }).limit(1).maybeSingle()
  return NextResponse.json({ link, document: clientDocumentFields(document), signature }, { headers: { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' } })
}
