import { NextRequest, NextResponse } from 'next/server'
export const dynamic = 'force-dynamic'
export const revalidate = 0
export const fetchCache = 'force-no-store'
import { createClient } from '@supabase/supabase-js'
import crypto from 'crypto'
import { authenticateClientRequest } from '@/lib/ads/server-guard'
import { isClientVisibleDocument, resolveDocumentToken } from '@/lib/document-access'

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

function parseUserAgent(ua: string) {
  let browser = 'Unknown Browser'
  let os = 'Unknown OS'
  let device = 'Desktop'

  // Browser detection
  if (ua.includes('Firefox')) browser = 'Firefox'
  else if (ua.includes('Chrome') && !ua.includes('Chromium')) browser = 'Chrome'
  else if (ua.includes('Safari') && !ua.includes('Chrome')) browser = 'Safari'
  else if (ua.includes('Edge')) browser = 'Edge'
  else if (ua.includes('MSIE') || ua.includes('Trident/')) browser = 'Internet Explorer'

  // OS detection
  if (ua.includes('Windows')) os = 'Windows'
  else if (ua.includes('iPhone') || ua.includes('iPad')) os = 'iOS'
  else if (ua.includes('Macintosh') || ua.includes('Mac OS')) os = 'macOS'
  else if (ua.includes('Linux')) os = 'Linux'
  else if (ua.includes('Android')) os = 'Android'

  // Device detection
  if (ua.includes('Mobi') || ua.includes('Android') || ua.includes('iPhone')) device = 'Mobile'
  else if (ua.includes('iPad') || ua.includes('Tablet')) device = 'Tablet'

  return { browser, os, device }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const {
      token,
      clientName,
      company,
      email,
      phone,
      signatureType,
      signatureImage,
      signatureText,
      signatureFont,
      agreementAccepted
    } = body

    if (!supabase) {
      return NextResponse.json({ error: 'Supabase is not configured' }, { status: 500 })
    }

    if (!clientName || !email || !['drawn', 'typed'].includes(signatureType) || agreementAccepted !== true) {
      return NextResponse.json({ error: 'Missing required signature parameters' }, { status: 400 })
    }

    if (typeof clientName !== 'string' || clientName.length > 200 || typeof email !== 'string' || email.length > 320 ||
      (signatureType === 'typed' && (typeof signatureText !== 'string' || !signatureText.trim() || signatureText.length > 2000)) ||
      (signatureType === 'drawn' && (typeof signatureImage !== 'string' || signatureImage.length > 3000000 || !/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(signatureImage)))) {
      return NextResponse.json({ error: 'Invalid signature details' }, { status: 400 })
    }

    const client = token ? null : await authenticateClientRequest(request)
    const tokenRecord = token ? await resolveDocumentToken(token) : client?.session ? {
      document_id: body.id, document_type: body.type, created_by: client.session.email
    } : null
    if (!tokenRecord) return NextResponse.json({ error: 'Invalid session or signing link' }, { status: 401 })

    const { document_id: docId, document_type: docType } = tokenRecord
    const tableName = TABLE_MAP[docType]

    if (!tableName) {
      return NextResponse.json({ error: `Unsupported document type: ${docType}` }, { status: 400 })
    }

    // 2. Fetch the raw document record
    const { data: docRecord, error: docError } = await supabase
      .from(tableName)
      .select('*')
      .eq('id', docId)
      .maybeSingle()

    if (docError || !docRecord) {
      return NextResponse.json({ error: 'Document not found' }, { status: 404 })
    }

    if (!isClientVisibleDocument(docRecord) || (!token && docRecord.client_id !== client?.session?.clientId)) {
      return NextResponse.json({ error: 'Document is no longer available for signing' }, { status: 403 })
    }

    // 3. Gather client details and fingerprint
    const ip = request.headers.get('x-forwarded-for')?.split(',')[0].trim() || request.headers.get('x-real-ip') || 'unknown'
    const userAgentStr = request.headers.get('user-agent') || ''
    const { browser, os, device } = parseUserAgent(userAgentStr)

    // Generate unique verification ID
    const randomBytes = crypto.randomBytes(6).toString('hex').toUpperCase()
    const verificationId = `CERT-${randomBytes.slice(0, 4)}-${randomBytes.slice(4, 8)}-${randomBytes.slice(8, 12)}`

    // Generate hash of current document record
    const docString = JSON.stringify(docRecord)
    const documentHash = crypto.createHash('sha256').update(docString).digest('hex')

    const requestKey = crypto.createHash('sha256').update(JSON.stringify([
      docType, docId, token || client?.session?.authUserId, clientName, company || '', email, phone || '',
      signatureType, signatureImage || '', signatureText || '', signatureFont || 'DancingScript'
    ])).digest('hex')
    const { data, error } = await supabase.rpc('portal_sign_document', {
      p_type: docType, p_id: docId, p_client_id: client?.session?.clientId || null, p_token: token || null,
      p_expected: docRecord, p_request_key: requestKey,
      p_signature: { client_name: clientName, company: company || null, email, phone: phone || null,
        signature_type: signatureType, signature_image: signatureImage || null, signature_text: signatureText || null,
        signature_font: signatureFont || 'DancingScript', browser, operating_system: os, device_type: device,
        ip_address: ip, created_by: client?.session?.email || 'Signing link', document_hash: documentHash,
        agreement_accepted: true, verification_id: verificationId }
    })
    if (error) return NextResponse.json({ error: error.code === 'P0001' ? error.message : 'Unable to complete signing. Please retry.' }, { status: error.code === 'P0001' ? 409 : 503 })
    return NextResponse.json({ success: true, ...data, browser, os, ip })
  } catch (err: any) {
    console.error('[SIGN DOCUMENT API]', err)
    return NextResponse.json(
      { error: err?.message || 'E-signature processing failed' },
      { status: 500 }
    )
  }
}
