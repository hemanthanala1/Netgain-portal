import { NextRequest, NextResponse } from 'next/server'
import { authenticateStaffRequest } from '@/lib/ads/server-guard'
import { getTemplateById, loadStoredTemplates } from '@/lib/document-templates/store'
import { interpolateTemplateHtml } from '@/lib/document-templates/html'
import type { DocumentCategory, DocumentRenderData } from '@/lib/document-templates/types'
import fs from 'fs'
import path from 'path'

export const dynamic = 'force-dynamic'

const SETTINGS_PATH = path.join(process.cwd(), '.nbos-settings.json')

function readSettings() {
  try { return JSON.parse(fs.readFileSync(SETTINGS_PATH, 'utf8')) } catch { return {} }
}

export async function POST(request: NextRequest) {
  const auth = await authenticateStaffRequest(request, 'documents:read')
  if (!auth.user) return auth.errorResponse!
  try {
    const body = await request.json()
    const payload = body.document || {}
    const category = body.category as DocumentCategory
    const templateId = String(body.templateId || payload.templateId || '')
    if (!['Quotation', 'Invoice', 'SOW', 'Agreement'].includes(category)) {
      return NextResponse.json({ error: 'A valid document category is required.' }, { status: 400 })
    }

    const storedMatch = (await loadStoredTemplates()).find(item => item.id === templateId && item.category === category && !item.archivedAt)
    const template = storedMatch || await getTemplateById(templateId, category)
    if (template.category !== category) return NextResponse.json({ error: 'The selected template belongs to a different document category.' }, { status: 400 })
    if (!template.htmlContent) return NextResponse.json({ error: 'The selected template does not contain an uploaded HTML design.' }, { status: 404 })

    const settings = readSettings()
    const company = settings.company || {}
    const clientInfo = payload.clientInfo || {}
    const items = (payload.items || []).map((item: any) => {
      const quantity = Number(item.quantity) || 1
      const unitPrice = Number(item.unitPrice ?? item.finalPrice ?? item.price) || 0
      const amount = Number(item.amount ?? item.total) || unitPrice * quantity
      return {
        name: item.name || item.serviceName || item.service_name || 'Service',
        description: Array.isArray(item.deliverables) ? item.deliverables.join('\n') : (item.description || ''),
        quantity,
        unitPrice,
        amount,
      }
    })
    const subtotal = Number(payload.subtotal) || 0
    const discountAmount = Number(payload.discountTotal) || 0
    const totalAmount = Number(payload.grandTotal ?? payload.total) || 0
    const gstPercent = Number(payload.docsSettings?.gstRate ?? payload.gstRate) || 0
    const data: DocumentRenderData = {
      category,
      docNumber: String(payload.docNumber || ''),
      issueDate: String(payload.date || ''),
      dueDate: String(payload.dueDate || payload.validUntil || ''),
      effectiveDate: String(payload.effectiveDate || ''),
      endDate: String(payload.endDate || ''),
      currency: 'INR',
      projectTitle: String(payload.projectTitle || ''),
      business: {
        name: company.name || 'Netgain Studio',
        address: company.address || '',
        email: company.email || '',
        phone: company.phone || '',
        website: company.website || '',
        gst: company.gst || '',
        pan: company.pan || '',
        logo: company.logo || '',
      },
      client: {
        name: String(payload.clientName || ''),
        company: String(payload.companyName || clientInfo.business || ''),
        address: String(clientInfo.address || ''),
        email: String(clientInfo.email || ''),
        phone: String(clientInfo.mobile || ''),
        gst: String(clientInfo.gst || ''),
      },
      items,
      subtotal,
      discountAmount,
      taxableAmount: Math.max(0, subtotal - discountAmount),
      gstPercent,
      gstAmount: Math.max(0, totalAmount - (subtotal - discountAmount)),
      totalAmount,
      terms: String(payload.docsSettings?.customTerms || payload.docsSettings?.invoiceTerms || ''),
      scope: String(payload.content || ''),
      timeline: String(payload.timeline || ''),
      notes: String(payload.notes || ''),
      signatory: settings.founder?.name || 'For Netgain Studio',
      payment: {
        terms: String(payload.docsSettings?.paymentTermsOneTime || payload.docsSettings?.invoiceTerms || payload.docsSettings?.customTerms || ''),
        upiId: String(settings.bank?.upiId || ''),
        upiPayeeName: String(settings.bank?.accountName || company.name || ''),
        accountName: String(settings.bank?.accountName || ''),
        accountNumber: String(settings.bank?.accountNumber || ''),
        ifsc: String(settings.bank?.ifsc || ''),
        bankName: String(settings.bank?.bank || ''),
        paidAt: payload.paidAt || null,
        isPaid: Boolean(payload.paidAt || String(payload.status || '').toLowerCase() === 'paid'),
      },
      advancePercent: Number(payload.advancePercent) || 0,
      advanceAmount: Number(payload.advanceAmount) || 0,
      amountInWords: String(payload.amountInWords || ''),
      fields: payload.templateFields && typeof payload.templateFields === 'object' ? payload.templateFields : {},
    }

    return NextResponse.json({ html: interpolateTemplateHtml(template.htmlContent, data), templateName: template.name })
  } catch (error: any) {
    console.error('[Document Template Render API]', error)
    return NextResponse.json({ error: error.message || 'Could not render this HTML template.' }, { status: 500 })
  }
}
