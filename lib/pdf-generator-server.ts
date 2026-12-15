import { invoiceBalance } from './document-templates/layout'
import { cachedPdf } from './pdf-render-cache'
import { interpolateTemplateHtml } from './document-templates/html'
import { convertPdfPayloadToRenderData } from './document-templates/renderer'
import { renderToBuffer } from '@react-pdf/renderer'
import React from 'react'
import { NbosDocument, PdfPayload } from './pdf-template'
import { SupabaseClient } from '@supabase/supabase-js'
import path from 'path'
import fs from 'fs'
import QRCode from 'qrcode'
import { getTemplateById } from './document-templates/store'
import { getOrSetServerCache } from './server-cache'
import { resolveConfiguredGstRate } from './gst-utils'

const SETTINGS_PATH = path.join(process.cwd(), '.nbos-settings.json')

function loadSettings(): any {
  try {
    if (fs.existsSync(SETTINGS_PATH)) {
      return JSON.parse(fs.readFileSync(SETTINGS_PATH, 'utf-8'))
    }
  } catch (_) {}
  return {}
}

async function loadPdfSettings(supabase: SupabaseClient | null) {
  // Load all saved settings sections
  let saved = loadSettings()

  if (supabase) {
    try {
      const data = await getOrSetServerCache('portal:company_settings', 60, async () => {
        const { data: row } = await supabase
          .from('company_settings')
          .select('*')
          .order('updated_at', { ascending: false })
          .limit(1)
          .maybeSingle()
        return row || null
      })
      if (data) {
        saved = {
          company: data.company || saved.company,
          founder: data.founder || saved.founder,
          bank: data.bank || saved.bank,
          comm: data.comm || saved.comm,
          ai: data.ai || saved.ai,
          docs: data.docs || saved.docs,
        }
      }
    } catch (e) {
      console.error('Failed to load settings from DB for PDF', e)
    }
  }

  return saved
}

export function resolvePdfTemplate(docType: string, templateId?: string) {
  const category = docType === 'Quotation' || docType === 'Invoice' || docType === 'SOW' || docType === 'Agreement'
    ? docType : undefined
  return getTemplateById(templateId || '', category)
}

export async function generatePdfBuffer(
  payload: PdfPayload,
  supabase: SupabaseClient | null,
  template?: Awaited<ReturnType<typeof resolvePdfTemplate>>
) {
  const [saved, resolvedTemplate] = await Promise.all([
    loadPdfSettings(supabase),
    template ?? resolvePdfTemplate(payload.docType, payload.templateId),
  ])

  const rawCompany = saved?.company || {}
  const sigDisabledForDoc =
    (payload.docType === 'Quotation' && rawCompany.sigQuotation === false) ||
    (payload.docType === 'Invoice' && rawCompany.sigInvoice === false) ||
    (payload.docType === 'SOW' && rawCompany.sigSow === false) ||
    (payload.docType === 'Agreement' && rawCompany.sigAgreement === false)

  // Company info for header / footer
  const company = {
    ...rawCompany,
    name:    rawCompany.name    || 'Netgain Studio',
    email:   rawCompany.email   || 'mail.netgain@gmail.com',
    phone:   rawCompany.phone   || '9347102347 | 9392469669',
    website: rawCompany.website || 'netgain.studio',
    gst:     rawCompany.gst     || '',
    address: rawCompany.address || 'Hyderabad, Telangana, India',
    stamp:   rawCompany.stamp   || '',
    primaryColor: resolvedTemplate.accentColor || rawCompany.primaryColor,
    accentColor: rawCompany.accentColor || resolvedTemplate.accentColor,
    // Payload companySettings always wins over saved for doc-specific overrides
    ...(payload.companySettings || {}),
    signature: sigDisabledForDoc ? '' : (payload.companySettings?.signature || rawCompany.signature || saved?.founder?.signature || ''),
  }

  // Bank details for invoice content
  const bank = {
    accountName:   saved?.bank?.accountName   || company.name,
    accountNumber: saved?.bank?.accountNumber || '',
    ifsc:          saved?.bank?.ifsc          || '',
    bank:          saved?.bank?.bank          || '',
    upiId:         saved?.bank?.upiId         || '',
  }

  // Founder info
  const founder = {
    name:        saved?.founder?.name        || '',
    designation: saved?.founder?.designation || 'Founder & CEO',
    email:       saved?.founder?.email       || company.email,
    phone:       saved?.founder?.phone       || '',
  }

  // Document settings (Terms, Payment terms, Tagline)
  const docs = {
    tagline:             saved?.docs?.tagline             || 'Your Growth Partner, Powered by AI',
    quotationValidity:   saved?.docs?.quotationValidity   || '14',
    paymentTermsOneTime: saved?.docs?.paymentTermsOneTime || '50% advance to begin, 50% balance on final delivery',
    paymentTermsMonthly: saved?.docs?.paymentTermsMonthly || 'Full monthly fee payable in advance each cycle',
    gstRate:             String(resolveConfiguredGstRate(saved?.docs, 0)),
    extraTerms:          saved?.docs?.extraTerms          || '',
    paymentSchedule:     saved?.docs?.paymentSchedule     || '- 50% advance payment to commence work\n- Remaining balance due upon project completion / monthly for retainers\n- All amounts are exclusive of applicable GST',
    invoiceTerms:        saved?.docs?.invoiceTerms        || '',
    invoiceNotes:        saved?.docs?.invoiceNotes        || '',
    invoicePaymentInstructions: saved?.docs?.invoicePaymentInstructions || '',
    invoiceFooter:       saved?.docs?.invoiceFooter       || '',
    invoiceAdditionalText: saved?.docs?.invoiceAdditionalText || '',
    ...(payload.docsSettings || {}),
  }

  const useCollection = ['Quotation','Invoice','SOW','Agreement'].includes(payload.docType)
    && !payload.templateFields?.legacyIssued && !payload.templateFields?.legacyContent
  const enriched: PdfPayload = {
    ...payload,
    templateId: useCollection ? resolvedTemplate.id : payload.templateId,
    layout: useCollection ? resolvedTemplate.layout : undefined,
    companySettings: company,
    bankSettings: bank,
    founderSettings: founder,
    docsSettings: docs,
  }

  const buffer = await cachedPdf(enriched, resolvedTemplate.htmlContent, async () => {
    // Generate UPI QR code for Invoice documents
    let qrDataUrl = ''
    if (bank.upiId && enriched.docType === 'Invoice' && invoiceBalance(enriched)>0) {
      const docRef = enriched.docNumber || 'INV'
      const invoiceAmt = invoiceBalance(enriched)
      const upiUri = `upi://pay?pa=${encodeURIComponent(bank.upiId)}&pn=${encodeURIComponent(bank.accountName || company.name)}&am=${(Math.round(invoiceAmt * 100) / 100).toFixed(2)}&cu=INR&tn=${encodeURIComponent('Invoice ' + docRef)}`
      try {
        qrDataUrl = await QRCode.toDataURL(upiUri, { width: 140, margin: 1, errorCorrectionLevel: 'M' })
      } catch (err) {
        console.warn('[PDF Generator] QR unavailable. Showing UPI ID only.', err)
      }
    }

    // Attach qrCodeDataUrl and bank details to enriched payload
    enriched.bankSettings = {
      ...bank,
      qrCodeDataUrl: qrDataUrl || undefined
    }

    // Replace __BANK_DETAILS__ token in content with actual saved bank settings
    if (enriched.content && enriched.content.includes('__BANK_DETAILS__')) {
      const bankLines: string[] = []
      if (bank.accountName)   bankLines.push(`- **Account Name:** ${bank.accountName}`)
      if (bank.accountNumber) bankLines.push(`- **Account No:** ${bank.accountNumber}`)
      if (bank.bank)          bankLines.push(`- **Bank:** ${bank.bank}`)
      if (bank.ifsc)          bankLines.push(`- **IFSC:** ${bank.ifsc}`)
      if (bank.upiId) {
        bankLines.push(`- **UPI ID:** ${bank.upiId}`)
        if (qrDataUrl) {
          bankLines.push(`__QR_CODE__${qrDataUrl}__`)
        }
      }
      if (bankLines.length === 0) bankLines.push('- Bank details not configured. Please update in Settings.')
      if (enriched.content) {
        if (Array.isArray(enriched.content)) enriched.content = enriched.content.join('\n')
        enriched.content = enriched.content.replace('__BANK_DETAILS__', bankLines.join('\n'))
      }
    }

    // Replace __PAYMENT_SCHEDULE__ token in content
    if (enriched.content) {
      if (Array.isArray(enriched.content)) enriched.content = enriched.content.join('\n')
      if (enriched.content.includes('__PAYMENT_SCHEDULE__')) {
        enriched.content = enriched.content.replace('__PAYMENT_SCHEDULE__', docs.paymentSchedule)
      }
    }

    // Replace __COMPANY_NAME__ and __FOUNDER_NAME__ tokens
    if (enriched.content) {
      if (Array.isArray(enriched.content)) enriched.content = enriched.content.join('\n')
      enriched.content = enriched.content
        .replace(/__COMPANY_NAME__/g, company.name)
        .replace(/__FOUNDER_NAME__/g, founder.name || 'Authorised Signatory')
    }

    // Render PDF buffer (pure JS, no Python)
    if (useCollection && resolvedTemplate.htmlContent) {
      const { renderHtmlPdf } = await import('./document-templates/pdf')
      const data = await convertPdfPayloadToRenderData(enriched)
      return renderHtmlPdf(interpolateTemplateHtml(resolvedTemplate.htmlContent, data))
    }
    return renderToBuffer(React.createElement(NbosDocument, { payload: enriched }) as any)
  })

  const docType = payload.docType || 'Document'
  const clientSlug = (payload.clientName || 'client').replace(/\s+/g, '_')
  const filename = `${docType}_${clientSlug}_${Date.now()}.pdf`

  return { buffer, filename }
}
