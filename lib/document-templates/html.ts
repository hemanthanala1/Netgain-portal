import type { DocumentRenderData } from './types'

export function sanitizeTemplateHtml(html: string): string {
  if (!html) return ''
  return html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|iframe|object|embed|applet|base)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<(script|iframe|object|embed|applet|base|meta)\b[^>]*\/?>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src|xlink:href)\s*=\s*(["'])\s*(?:javascript:|vbscript:)[\s\S]*?\2/gi, '$1="#"')
    .replace(/url\(\s*["']?\s*javascript:[^)]*\)/gi, 'none')
}

function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char] || char)
}

function lineBreaks(value: unknown): string {
  return escapeHtml(value).replace(/\r?\n/g, '<br>')
}

export function interpolateTemplateHtml(templateHtml: string, data: DocumentRenderData): string {
  const safeHtml = sanitizeTemplateHtml(templateHtml)
  const itemRows = (data.items || []).map(item =>
    `<tr><td>${escapeHtml(item.name)}</td><td>${escapeHtml(item.description || '')}</td><td>${escapeHtml(item.quantity)}</td><td>${escapeHtml(item.unitPrice)}</td><td>${escapeHtml(item.amount)}</td></tr>`
  ).join('')

  const values: Record<string, unknown> = {
    ...(data.fields || {}),
    category: data.category,
    docNumber: data.docNumber,
    issueDate: data.issueDate,
    date: data.issueDate,
    dueDate: data.dueDate,
    validUntil: data.dueDate,
    effectiveDate: data.effectiveDate,
    endDate: data.endDate,
    projectTitle: data.projectTitle,
    companyName: data.business?.name,
    companyAddress: data.business?.address,
    companyEmail: data.business?.email,
    companyPhone: data.business?.phone,
    companyGst: data.business?.gst,
    clientName: data.client?.name,
    clientCompany: data.client?.company,
    clientAddress: data.client?.address,
    clientEmail: data.client?.email,
    clientPhone: data.client?.phone,
    clientGst: data.client?.gst,
    subtotal: data.subtotal,
    discountAmount: data.discountAmount,
    taxableAmount: data.taxableAmount,
    discountPercent: data.discountPercent,
    gstPercent: data.gstPercent,
    gstAmount: data.gstAmount,
    total: data.totalAmount,
    totalAmount: data.totalAmount,
    currency: data.currency || 'INR',
    terms: data.terms,
    content: data.scope,
    notes: data.notes,
    scope: Array.isArray(data.scope) ? data.scope.join('\n') : data.scope,
    timeline: data.timeline,
    responsibilities: data.responsibilities,
    signatory: data.signatory,
    paymentTerms: data.payment?.terms,
    upiId: data.payment?.upiId,
    upiPayeeName: data.payment?.upiPayeeName,
    accountName: data.payment?.accountName,
    accountNumber: data.payment?.accountNumber,
    ifsc: data.payment?.ifsc,
    bankName: data.payment?.bankName,
    paidAt: data.payment?.paidAt,
    isPaid: data.payment?.isPaid,
    advancePercent: data.advancePercent,
    advanceAmount: data.advanceAmount,
    amountInWords: data.amountInWords,
    items: itemRows,
  }

  let rendered = safeHtml.replace(/{{#items}}([\s\S]*?){{\/items}}/g, (_match, rowTemplate: string) =>
    (data.items || []).map((item, index) => rowTemplate.replace(/{{\s*item\.(name|description|quantity|unitPrice|amount|index)\s*}}/g, (_token, key: string) => {
      const itemValue = key === 'index' ? index + 1 : (item as any)[key]
      return escapeHtml(itemValue)
    })).join('')
  )

  rendered = rendered.replace(/{{\s*([a-zA-Z][\w.]*)\s*}}/g, (_token, key: string) => {
    if (key === 'items') return itemRows
    if (key === 'qrCode') {
      const image = data.payment?.qrCodeDataUrl || ''
      return /^data:image\/png;base64,[a-zA-Z0-9+/=]+$/.test(image) ? `<img alt="Payment QR code" width="140" height="140" src="${image}">` : ''
    }
    const value = values[key]
    if (key === 'terms' || key === 'notes' || key === 'scope' || key === 'responsibilities' || key === 'paymentTerms') return lineBreaks(value)
    return escapeHtml(value)
  })

  if (data.clientSignature) {
    const sig = data.clientSignature
    const image = sig.signatureImage || ''
    const mark = /^data:image\/(?:png|jpeg);base64,[a-zA-Z0-9+/=]+$/.test(image)
      ? `<img alt="Client signature" src="${image}" style="max-width:180px;max-height:65px">`
      : `<p>${escapeHtml(sig.signatureText || sig.name)}</p>`
    const certificate = `<section class="portal-signature" style="margin-top:24px;padding-top:12px;border-top:1px solid #ccc;break-inside:avoid"><strong>Client signature</strong>${mark}<p>${escapeHtml(sig.name)}<br>Signed: ${escapeHtml(sig.signedAt)}<br>Verification ID: ${escapeHtml(sig.verificationId)}</p></section>`
    rendered = /<\/body>/i.test(rendered) ? rendered.replace(/<\/body>/i, certificate + '</body>') : rendered + certificate
  }

  const htmlDocument = /<html[\s>]/i.test(rendered)
    ? rendered
    : `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>@page{size:A4;margin:12mm}html,body{margin:0;background:#fff}body{font-family:Arial,sans-serif;color:#111}*{box-sizing:border-box}img{max-width:100%}@media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}</style></head><body>${rendered}</body></html>`

  if (/<head[\s>]/i.test(htmlDocument)) {
    return htmlDocument.replace(/<head([^>]*)>/i, '<head$1><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">')
  }
  return htmlDocument
}
