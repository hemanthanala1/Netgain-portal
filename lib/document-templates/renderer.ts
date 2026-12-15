/**
 * Netgain Studio ERP — Document Template System Renderer
 * Generates professional HTML & printable documents matching netgain_document_builder.html.
 * Supports Quotations, Invoices (with scannable UPI QR codes), Scope of Work (SOW), and Service Agreements.
 */

import QRCode from 'qrcode'
import type { DocumentCategory, DocumentRenderData, DocumentTemplate } from './types'
import type { PdfPayload } from '../pdf-template'
import { resolveConfiguredGstRate } from '../gst-utils'

export function esc(s: any): string {
  if (s === null || s === undefined) return ''
  return String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c] || c))
}

export function nl(s: any): string {
  return esc(s).replace(/\n/g, '<br>')
}

export function formatMoney(val: number, currency = 'INR'): string {
  const num = Number(val) || 0
  const symbols: Record<string, string> = {
    INR: '₹',
    USD: '$',
    EUR: '€',
    GBP: '£'
  }
  const symbol = symbols[currency] || '₹'
  return `${symbol}${num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`
}

export function amountInWords(num: number, currency = 'INR'): string {
  if (!Number.isFinite(num)) return ''
  const minor = Math.round(num * 100)
  const n = Math.floor(minor / 100)
  if (minor === 0) return 'Zero only'
  if (n < 0) return 'Zero only'
  if (n > 999999999) return formatMoney(n, currency)

  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen'
  ]
  const tens = [
    '', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'
  ]

  function under1000(x: number): string {
    let s = ''
    if (x >= 100) {
      s += ones[Math.floor(x / 100)] + ' Hundred '
      x %= 100
    }
    if (x >= 20) {
      s += tens[Math.floor(x / 10)] + ' '
      x %= 10
    }
    if (x > 0) {
      s += ones[x] + ' '
    }
    return s.trim()
  }

  let rem = n
  let out = ''
  const scales: [number, string][] = [
    [10000000, 'Crore'],
    [100000, 'Lakh'],
    [1000, 'Thousand'],
    [1, '']
  ]

  for (const [v, label] of scales) {
    const q = Math.floor(rem / v)
    if (q) {
      out += under1000(q) + (label ? ' ' + label : '') + ' '
      rem %= v
    }
  }

  const currencyNames: Record<string, string> = {
    INR: 'Rupees',
    USD: 'Dollars',
    EUR: 'Euros',
    GBP: 'Pounds'
  }
  const currLabel = currencyNames[currency] || 'Rupees'

  return currLabel+' '+(out.trim() || 'Zero')+(minor%100 ? ' and '+under1000(minor%100)+(currency==='INR'?' Paise':' Cents'):'')+' Only'
}

export function generateUpiUri(params: {
  upiId: string
  payeeName: string
  amount: number
  currency?: string
  docNumber: string
}): string {
  const urlParams = new URLSearchParams({
    pa: params.upiId.trim(),
    pn: params.payeeName.trim(),
    am: (Math.round(params.amount * 100) / 100).toFixed(2),
    cu: params.currency || 'INR',
    tn: `Invoice ${params.docNumber}`
  })
  return `upi://pay?${urlParams.toString()}`
}

export async function generateUpiQrCodeDataUrl(params: {
  upiId: string
  payeeName: string
  amount: number
  currency?: string
  docNumber: string
}): Promise<string> {
  const uri = generateUpiUri(params)
  return QRCode.toDataURL(uri, {
    width: 140,
    margin: 1,
    color: {
      dark: '#111827',
      light: '#ffffff'
    },
    errorCorrectionLevel: 'M'
  })
}

/**
 * Converts existing ERP PdfPayload into the DocumentRenderData format
 */
export async function convertPdfPayloadToRenderData(payload: PdfPayload): Promise<DocumentRenderData> {
  const comp = payload.companySettings || {}
  const bank = payload.bankSettings || {}
  const founder = payload.founderSettings || {}
  const docs = payload.docsSettings || {}
  const items = payload.items || []

  const category = (payload.docType === 'Quotation' || payload.docType === 'Invoice' || payload.docType === 'SOW' || payload.docType === 'Agreement')
    ? payload.docType
    : 'Quotation'

  const subtotal = Number(payload.subtotal) || items.reduce((acc, it) => acc + (it.finalPrice * (it.quantity || 1)), 0)
  const discountAmount = Number(payload.discountTotal) || 0
  const gstRate = resolveConfiguredGstRate(docs, 18)
  const taxableAmount = Math.max(0, subtotal - discountAmount)
  const gstAmount = Math.round((taxableAmount * gstRate / 100) * 100) / 100
  const totalAmount = payload.grandTotal != null ? Number(payload.grandTotal) : (taxableAmount + gstAmount)

  const docNumber = payload.docNumber || (payload.clientName
    ? `${category.substring(0, 3).toUpperCase()}-${new Date().getFullYear()}-${payload.clientName.replace(/\s+/g, '-').toUpperCase().substring(0, 8)}`
    : `${category.substring(0, 3).toUpperCase()}-${Date.now().toString().slice(-6)}`)

  // Generate UPI QR if Invoice and UPI is configured
  let qrCodeDataUrl = ''
  if (category === 'Invoice' && bank.upiId && !bank.qrCodeDataUrl) {
    try {
      qrCodeDataUrl = await generateUpiQrCodeDataUrl({
        upiId: bank.upiId,
        payeeName: bank.accountName || comp.name || 'Netgain Studio',
        amount: totalAmount,
        currency: 'INR',
        docNumber
      })
    } catch (e) {
      console.warn('[Renderer] Failed to generate UPI QR code:', e)
    }
  }

  const todayStr = new Date().toISOString().split('T')[0]
  const due = new Date()
  due.setDate(due.getDate() + (Number(docs.quotationValidity) || 15))
  const dueDateStr = due.toISOString().split('T')[0]

  return {
    category,
    docNumber,
    issueDate: payload.date || todayStr,
    dueDate: payload.validUntil || dueDateStr,
    currency: 'INR',
    projectTitle: payload.projectTitle || `${category} — ${payload.clientName}`,
    business: {
      name: comp.name || 'Netgain Studio',
      mark: (comp.name || 'N').charAt(0).toUpperCase(),
      address: comp.address || 'Hyderabad, Telangana, India',
      email: comp.email || 'hello@netgain.studio',
      phone: comp.phone || '+91 9347102347',
      website: comp.website || 'netgain.studio',
      gst: comp.gst,
      pan: comp.panNumber,
      logo: comp.logo
    },
    client: {
      name: payload.clientName || 'Client Name',
      company: payload.companyName,
      address: payload.clientInfo?.address || '',
      email: payload.clientInfo?.email,
      phone: payload.clientInfo?.mobile,
      gst: payload.clientInfo?.gst
    },
    items: items.map((it) => ({
      name: it.serviceName,
      description: it.deliverables?.join('\n') || '',
      quantity: it.quantity || 1,
      unitPrice: it.finalPrice,
      amount: it.finalPrice * (it.quantity || 1)
    })),
    subtotal,
    discountAmount,
    taxableAmount,
    gstPercent: gstRate,
    gstAmount,
    totalAmount,
    advancePercent: 30,
    advanceAmount: Math.round(totalAmount * 0.3 * 100) / 100,
    amountInWords: amountInWords(totalAmount, 'INR'),
    payment: {
      terms: docs.paymentTermsOneTime || (docs as any)?.paymentSchedule || '30% advance to begin. Remaining balance payable before handover.',
      upiId: bank.upiId,
      upiPayeeName: bank.accountName || comp.name || 'Netgain Studio',
      accountName: bank.accountName,
      accountNumber: bank.accountNumber,
      ifsc: bank.ifsc,
      bankName: bank.bank,
      qrCodeDataUrl: bank.qrCodeDataUrl || qrCodeDataUrl,
      paidAt: payload.paidAt,
      isPaid: Boolean(payload.paidAt)
    },
    scope: Array.isArray(payload.content) ? payload.content.join('\n') : (payload.content || 'UI/UX design and responsive application development'),
    timeline: '2–3 weeks from receipt of advance and content',
    responsibilities: 'Provide approved content, brand assets, feedback and required account access on time.',
    terms: docs.customTerms || docs.extraTerms || 'Validity: 15 days from issue date. Work outside the agreed scope will be quoted separately.',
    notes: docs.invoiceNotes,
    signatory: founder.name ? `${founder.name} (${founder.designation || 'Authorised Signatory'})` : 'For Netgain Studio',
    fields: payload.templateFields,
    clientSignature: payload.signatureDetails ? {
      name: payload.signatureDetails.clientName,
      signedAt: payload.signatureDetails.signedAt,
      signatureImage: payload.signatureDetails.signatureImage,
      verificationId: payload.signatureDetails.verificationId,
      signatureText: payload.signatureDetails.signatureText
    } : undefined
  }
}

/**
 * Main HTML Document Generator matching Netgain Studio Design Specifications
 */
export async function renderDocumentHtml(
  data: DocumentRenderData,
  template?: DocumentTemplate
): Promise<string> {
  const category = data.category || 'Quotation'
  const isInvoice = category === 'Invoice'
  const isQuotation = category === 'Quotation'
  const isSow = category === 'SOW'
  const isAgreement = category === 'Agreement'

  // Accent & Banner colors
  const isGreen = isInvoice || isAgreement
  const brandColor = template?.accentColor || (isGreen ? '#15945b' : '#2478ed')
  const bannerBg = template?.bgBannerColor || (isGreen ? '#eaf8f0' : '#eaf3ff')
  const currency = data.currency || 'INR'

  // If invoice UPI QR code is needed and not yet generated
  let qrCodeDataUrl = data.payment?.qrCodeDataUrl || ''
  if (isInvoice && !qrCodeDataUrl && data.payment?.upiId) {
    try {
      qrCodeDataUrl = await generateUpiQrCodeDataUrl({
        upiId: data.payment.upiId,
        payeeName: data.payment.upiPayeeName || data.business.name || 'Netgain Studio',
        amount: data.totalAmount,
        currency,
        docNumber: data.docNumber
      })
    } catch (e) {
      console.warn('[Renderer] Failed to generate QR code data URL:', e)
    }
  }

  // Titles
  const titleMap: Record<DocumentCategory, string> = {
    Quotation: 'Quotation',
    Invoice: 'Tax Invoice',
    SOW: 'Scope of Work',
    Agreement: 'Service Agreement'
  }
  const docTitle = titleMap[category] || category

  // Scope deliverables array
  const scopeItems: string[] = typeof data.scope === 'string'
    ? data.scope.split('\n').map(s => s.replace(/^[-*•]\s*/, '').trim()).filter(Boolean)
    : (Array.isArray(data.scope) ? data.scope : [])

  // Line Items Table HTML
  const itemsHtml = data.items && data.items.length > 0
    ? data.items.map((it, i) => `
        <tr>
          <td style="width: 5%; text-align: center; color: #64748b;">${String(i + 1).padStart(2, '0')}</td>
          <td>
            <div class="item-name">${esc(it.name || 'Service Deliverable')}</div>
            ${it.description ? `<div class="item-desc">${nl(it.description)}</div>` : ''}
          </td>
          <td class="center">${Number(it.quantity) || 1}</td>
          <td class="num">${formatMoney(it.unitPrice, currency)}</td>
          <td class="num"><b>${formatMoney(it.amount || (it.unitPrice * (it.quantity || 1)), currency)}</b></td>
        </tr>
      `).join('')
    : '<tr><td colspan="5" style="text-align:center; padding:16px; color:#64748b;">No items added.</td></tr>'

  // Totals Breakdown HTML
  const totalsHtml = `
    <table class="totals">
      <tr>
        <td>Subtotal</td>
        <td>${formatMoney(data.subtotal, currency)}</td>
      </tr>
      ${(data.discountAmount || 0) > 0 ? `
        <tr>
          <td>Discount (${data.discountPercent ? `${data.discountPercent}%` : ''})</td>
          <td style="color:#dc2626;">− ${formatMoney(data.discountAmount || 0, currency)}</td>
        </tr>
      ` : ''}
      ${((Number(data.gstPercent) || 0) > 0 || (Number(data.gstAmount) || 0) > 0) ? `
        <tr>
          <td>Taxable Amount</td>
          <td>${formatMoney(data.taxableAmount || (data.subtotal - (data.discountAmount || 0)), currency)}</td>
        </tr>
        <tr>
          <td>GST (${Number(data.gstPercent) || 0}%)</td>
          <td>${formatMoney(data.gstAmount || 0, currency)}</td>
        </tr>
      ` : ''}
      <tr class="total">
        <td>Total Payable (${currency})</td>
        <td>${formatMoney(data.totalAmount, currency)}</td>
      </tr>
    </table>
    ${(isQuotation || isInvoice) ? `
      <div class="total-banner" style="background:${brandColor};">
        <span>${isInvoice ? 'Total Due Amount' : 'Quotation Total'}</span>
        <span>${formatMoney(data.totalAmount, currency)}</span>
      </div>
    ` : ''}
  `

  // Metadata Grid HTML
  const metaGridHtml = (isSow || isAgreement) ? `
    <div class="meta-grid">
      <div class="meta" style="border-left-color:${brandColor};">
        <div class="k">Document No.</div>
        <div class="v">${esc(data.docNumber)}</div>
      </div>
      <div class="meta" style="border-left-color:${brandColor};">
        <div class="k">Issue Date</div>
        <div class="v">${esc(data.issueDate)}</div>
      </div>
      <div class="meta" style="border-left-color:${brandColor};">
        <div class="k">Project</div>
        <div class="v">${esc(data.projectTitle || 'Client Project')}</div>
      </div>
      <div class="meta" style="border-left-color:${brandColor};">
        <div class="k">Timeline</div>
        <div class="v">${esc(data.timeline || 'As agreed')}</div>
      </div>
    </div>
  ` : `
    <div class="meta-grid">
      <div class="meta" style="border-left-color:${brandColor};">
        <div class="k">${docTitle} No.</div>
        <div class="v">${esc(data.docNumber)}</div>
      </div>
      <div class="meta" style="border-left-color:${brandColor};">
        <div class="k">Issue Date</div>
        <div class="v">${esc(data.issueDate)}</div>
      </div>
      <div class="meta" style="border-left-color:${brandColor};">
        <div class="k">${isInvoice ? 'Due Date' : 'Valid Until'}</div>
        <div class="v">${esc(data.dueDate || '15 days from issue')}</div>
      </div>
      <div class="meta" style="border-left-color:${brandColor};">
        <div class="k">Total Amount</div>
        <div class="v" style="color:${brandColor};">${formatMoney(data.totalAmount, currency)}</div>
      </div>
    </div>
  `

  // Parties (Prepared by & Prepared for)
  const partiesHtml = `
    <div class="parties">
      <div class="party">
        <h4 style="color:${brandColor};">Prepared by</h4>
        <strong>${esc(data.business.name || 'Netgain Studio')}</strong>
        <p>${nl(data.business.address || '')}</p>
        <p>${esc(data.business.email || '')}${data.business.phone ? ` · ${esc(data.business.phone)}` : ''}</p>
        ${data.business.gst ? `<p>GSTIN: <b>${esc(data.business.gst)}</b></p>` : ''}
        ${data.business.pan ? `<p>PAN: <b>${esc(data.business.pan)}</b></p>` : ''}
      </div>
      <div class="party">
        <h4 style="color:${brandColor};">${isInvoice ? 'Billed to / Client' : 'Prepared for'}</h4>
        <strong>${esc(data.client.company || data.client.name || 'Client Name')}</strong>
        ${data.client.company && data.client.name && data.client.company !== data.client.name ? `<p>Attn: ${esc(data.client.name)}</p>` : ''}
        <p>${nl(data.client.address || '')}</p>
        <p>${esc(data.client.email || '')}${data.client.phone ? ` · ${esc(data.client.phone)}` : ''}</p>
        ${data.client.gst ? `<p>GSTIN: <b>${esc(data.client.gst)}</b></p>` : ''}
      </div>
    </div>
  `

  // UPI QR Payment Block (Strictly according to Requirement 6)
  let qrPaymentBlock = ''
  if (isInvoice) {
    if (data.payment?.upiId) {
      qrPaymentBlock = `
        <div class="qr-payment">
          ${qrCodeDataUrl
            ? `<img src="${qrCodeDataUrl}" alt="UPI QR Code" style="width:112px; height:112px; image-rendering:pixelated;" />`
            : `<div style="width:112px; height:112px; display:grid; place-items:center; background:#f3f6fa; font-size:9px; text-align:center; padding:8px;">Generating QR...</div>`
          }
          <div class="qr-copy">
            <strong>Scan to pay via UPI</strong>
            <p><b>Payee:</b> ${esc(data.payment.upiPayeeName || data.business.name)}</p>
            <p><b>UPI ID:</b> <span class="upi-highlight">${esc(data.payment.upiId)}</span></p>
            <p><b>Amount:</b> ${formatMoney(data.totalAmount, currency)}</p>
            <p><b>Invoice:</b> ${esc(data.docNumber)}</p>
          </div>
        </div>
      `
    } else {
      // Fallback message when UPI ID is not configured
      qrPaymentBlock = `
        <div class="qr-payment-fallback">
          <p style="font-size:10px; color:#64748b; margin:0;">
            Bank transfer accepted via NEFT / IMPS. UPI ID not configured.
          </p>
        </div>
      `
    }
  }

  // Bank Wire Details (if available)
  const bankWireBlock = (isInvoice && data.payment?.accountNumber) ? `
    <div class="doc-section" style="margin-top:14px;">
      <h4 style="color:${brandColor};">Direct Bank Wire / NEFT Transfer</h4>
      <div style="font-size:10px; color:#516176; line-height:1.6;">
        <div><b>Bank:</b> ${esc(data.payment.bankName || 'HDFC Bank')}</div>
        <div><b>Account Name:</b> ${esc(data.payment.accountName || data.business.name)}</div>
        <div><b>Account Number:</b> ${esc(data.payment.accountNumber)}</div>
        <div><b>IFSC Code:</b> ${esc(data.payment.ifsc || '')}</div>
      </div>
    </div>
  ` : ''

  // Payment section
  const paymentSectionHtml = `
    <div class="doc-section">
      <h4 style="color:${brandColor};">Payment Terms</h4>
      <p>${nl(data.payment?.terms || 'Standard payment terms apply.')}</p>
      ${isQuotation && data.advanceAmount ? `
        <p><b>Suggested Advance (${data.advancePercent || 30}%):</b> ${formatMoney(data.advanceAmount, currency)}</p>
      ` : ''}
    </div>
  `

  // Terms section
  const termsSectionHtml = data.terms ? `
    <div class="doc-section">
      <h4 style="color:${brandColor};">Terms & Conditions</h4>
      <p>${nl(data.terms)}</p>
    </div>
  ` : ''

  // Additional notes
  const notesSectionHtml = data.notes ? `
    <div class="doc-section">
      <h4 style="color:${brandColor};">Additional Notes</h4>
      <p>${nl(data.notes)}</p>
    </div>
  ` : ''

  // SOW / Deliverables section
  const sowDeliverablesHtml = `
    <div class="doc-section">
      <h4 style="color:${brandColor};">${isSow ? 'Scope & Deliverables' : 'Project Scope & Deliverables'}</h4>
      <ul>
        ${scopeItems.map(item => `<li>${esc(item)}</li>`).join('')}
      </ul>
    </div>
    ${data.timeline ? `
      <div class="doc-section">
        <h4 style="color:${brandColor};">Timeline</h4>
        <p>${nl(data.timeline)}</p>
      </div>
    ` : ''}
    ${data.responsibilities ? `
      <div class="doc-section">
        <h4 style="color:${brandColor};">Client Responsibilities</h4>
        <p>${nl(data.responsibilities)}</p>
      </div>
    ` : ''}
  `

  // Service Agreement Clauses HTML
  const agreementContentHtml = `
    <div class="agreement-copy">
      <p>This Service Agreement (“Agreement”) is entered into on <b>${esc(data.issueDate)}</b> between <b>${esc(data.business.name)}</b> (“Service Provider”) and <b>${esc(data.client.company || data.client.name)}</b> (“Client”). Both parties agree to the following terms for the project <b>${esc(data.projectTitle || 'Services')}</b>.</p>
      <h4 style="color:${brandColor};">1. Services</h4>
      <p>The Service Provider will deliver the following agreed scope:</p>
      ${sowDeliverablesHtml}
      <h4 style="color:${brandColor};">2. Fees and payment</h4>
      <p>The project fee is <b>${formatMoney(data.totalAmount, currency)}</b>, inclusive of applicable taxes. ${nl(data.payment?.terms || '')}</p>
      <table class="items" style="margin:12px 0;">
        <thead>
          <tr style="background:${brandColor};">
            <th style="width:6%">#</th>
            <th>Item name & description</th>
            <th class="center">Qty</th>
            <th class="num">Unit price</th>
            <th class="num">Amount</th>
          </tr>
        </thead>
        <tbody>${itemsHtml}</tbody>
      </table>
      ${totalsHtml}
      <h4 style="color:${brandColor};">3. Client cooperation</h4>
      <p>${nl(data.responsibilities || 'The client shall furnish required assets and feedback in a timely manner.')}</p>
      <h4 style="color:${brandColor};">4. Change requests and exclusions</h4>
      <p>${nl(data.terms || 'Work outside this agreed scope will be quoted separately in a supplementary document.')}</p>
      <h4 style="color:${brandColor};">5. Acceptance & Execution</h4>
      <p>By signing below, both parties confirm that they have read and accepted the scope, fees, timeline, and terms stated in this document.</p>
      ${notesSectionHtml}
    </div>
    <div class="parties" style="margin-top:28px;">
      <div>
        <div class="signature"></div>
        <div class="sign-label">For ${esc(data.business.name)}<br>Authorised Signatory · Date: __________</div>
      </div>
      <div>
        ${data.clientSignature?.signatureImage ? `
          <div style="height:65px; display:flex; align-items:center; justify-content:center;">
            <img src="${data.clientSignature.signatureImage}" style="max-height:55px; max-width:160px;" alt="Signature" />
          </div>
        ` : `
          <div class="signature"></div>
        `}
        <div class="sign-label">
          For ${esc(data.client.company || data.client.name)}<br>
          ${data.clientSignature ? `Verified e-Signed: ${esc(data.clientSignature.signedAt)}` : 'Authorised Signatory · Date: __________'}
        </div>
      </div>
    </div>
  `

  // Main Category Content Layout
  let categoryLayout = ''
  if (isQuotation || isInvoice) {
    categoryLayout = `
      <table class="items">
        <thead>
          <tr style="background:${brandColor};">
            <th style="width:6%">#</th>
            <th>Item name & description</th>
            <th class="center">Qty</th>
            <th class="num">Unit price</th>
            <th class="num">Amount</th>
          </tr>
        </thead>
        <tbody>${itemsHtml}</tbody>
      </table>
      <div class="bottom-grid">
        <div>
          ${paymentSectionHtml}
          ${bankWireBlock}
          ${termsSectionHtml}
          ${notesSectionHtml}
        </div>
        <div>
          ${totalsHtml}
          ${qrPaymentBlock}
          <div class="doc-section" style="margin-top:14px;">
            <h4 style="color:${brandColor};">Amount in words</h4>
            <p style="font-weight:600; color:#1f2937;">${esc(data.amountInWords || amountInWords(data.totalAmount, currency))}</p>
          </div>
          <div class="signature"></div>
          <div class="sign-label">${esc(data.signatory || 'Authorised Signatory')} · Netgain Studio</div>
        </div>
      </div>
    `
  } else if (isSow) {
    categoryLayout = `
      <div class="doc-section">
        <h4 style="color:${brandColor};">Project Overview</h4>
        <p style="font-size:12px; font-weight:600; color:#1f2937;">${esc(data.projectTitle || 'Digital Engineering & Marketing Services')}</p>
      </div>
      ${sowDeliverablesHtml}
      <table class="items">
        <thead>
          <tr style="background:${brandColor};">
            <th style="width:6%">#</th>
            <th>Item name & description</th>
            <th class="center">Qty</th>
            <th class="num">Unit price</th>
            <th class="num">Amount</th>
          </tr>
        </thead>
        <tbody>${itemsHtml}</tbody>
      </table>
      <div class="bottom-grid">
        <div>
          ${termsSectionHtml}
          ${notesSectionHtml}
        </div>
        <div>
          ${totalsHtml}
          ${paymentSectionHtml}
          <div class="signature"></div>
          <div class="sign-label">Client Acceptance / Authorised Signatory</div>
        </div>
      </div>
    `
  } else if (isAgreement) {
    categoryLayout = agreementContentHtml
  }

  // Full Document Assembly
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(docTitle)} — ${esc(data.docNumber)}</title>
<style>
:root {
  --brand: ${brandColor};
  --brand-dark: #155fc7;
  --ink: #202938;
  --muted: #6b7280;
  --line: #dce3ec;
  --soft: #f4f7fb;
  --green: #15945b;
}
* { box-sizing: border-box; }
body {
  margin: 0;
  padding: 0;
  background: #edf2f8;
  color: var(--ink);
  font: 13px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, Helvetica, Arial, sans-serif;
  -webkit-font-smoothing: antialiased;
}
.document-container {
  max-width: 900px;
  margin: 20px auto;
  background: #ffffff;
  border: 1px solid #d9e1ea;
  box-shadow: 0 10px 35px rgba(23, 52, 91, 0.08);
  padding: 0 36px 36px;
  position: relative;
  min-height: 1100px;
}
.doc-top {
  margin: 0 -36px 24px;
  padding: 24px 36px;
  background: ${bannerBg};
  border-bottom: 4px solid ${brandColor};
  display: grid;
  grid-template-columns: 1.1fr 1fr;
  gap: 24px;
  align-items: start;
}
.company-logo {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 12px;
}
.company-mark {
  width: 46px;
  height: 46px;
  background: ${brandColor};
  color: #ffffff;
  border-radius: 8px;
  display: grid;
  place-items: center;
  font-weight: 900;
  font-size: 22px;
}
.company-name {
  font-size: 20px;
  font-weight: 800;
  letter-spacing: -0.03em;
  color: #111827;
}
.company-sub {
  font-size: 11px;
  color: #64748b;
}
.doc-top h3 {
  font-size: 13px;
  margin: 0 0 6px;
  color: #111827;
}
.doc-top p {
  font-size: 11px;
  color: #516176;
  margin: 3px 0;
  white-space: pre-line;
}
.doc-label {
  font-size: 10px;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: #64748b;
  font-weight: 800;
  margin-bottom: 5px;
}
.doc-title-row {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
  margin: 8px 0 20px;
}
.doc-title {
  font-size: 24px;
  letter-spacing: -0.03em;
  font-weight: 800;
  margin: 0;
  color: #111827;
}
.status-badge {
  font-size: 10px;
  border-radius: 20px;
  background: #dcfce7;
  color: #166534;
  padding: 4px 10px;
  font-weight: 800;
  display: inline-block;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}
.status-badge.paid {
  background: #fee2e2;
  color: #991b1b;
  border: 1px solid #f87171;
}
.meta-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 12px;
  margin: 0 0 22px;
}
.meta {
  border-left: 3px solid ${brandColor};
  padding-left: 9px;
  min-width: 0;
}
.meta .k {
  font-size: 10px;
  color: #7b8798;
  margin-bottom: 3px;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  font-weight: 700;
}
.meta .v {
  font-size: 12px;
  font-weight: 700;
  color: #111827;
  overflow-wrap: anywhere;
}
.parties {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 18px;
  margin-bottom: 22px;
}
.party {
  border: 1px solid #e5eaf0;
  border-radius: 8px;
  padding: 12px 14px;
  background: #fafcff;
}
.party h4 {
  font-size: 10px;
  text-transform: uppercase;
  letter-spacing: 0.07em;
  margin: 0 0 8px;
}
.party strong {
  display: block;
  font-size: 13px;
  margin-bottom: 4px;
  color: #111827;
}
.party p {
  font-size: 11px;
  color: #64748b;
  white-space: pre-line;
  margin: 2px 0;
}
.items {
  width: 100%;
  border-collapse: collapse;
  margin: 10px 0 24px;
  font-size: 11px;
}
.items thead {
  background: ${brandColor};
  color: #ffffff;
}
.items th {
  text-align: left;
  padding: 10px 8px;
  font-size: 10px;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}
.items td {
  padding: 11px 8px;
  border-bottom: 1px solid #e5eaf0;
  vertical-align: top;
}
.items td.num, .items th.num { text-align: right; }
.items td.center, .items th.center { text-align: center; }
.item-name {
  font-weight: 700;
  color: #1f2937;
}
.item-desc {
  color: #64748b;
  font-size: 10px;
  margin-top: 3px;
  white-space: pre-line;
}
.bottom-grid {
  display: grid;
  grid-template-columns: 1.2fr 0.8fr;
  gap: 28px;
}
.doc-section {
  margin-bottom: 16px;
}
.doc-section h4 {
  font-size: 10px;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  margin: 0 0 6px;
}
.doc-section p, .doc-section li {
  font-size: 10px;
  color: #586578;
  white-space: pre-line;
}
.doc-section p { margin: 3px 0; }
.doc-section ul { padding-left: 16px; margin: 5px 0; }
.totals {
  width: 100%;
  border-collapse: collapse;
  font-size: 11px;
}
.totals td {
  padding: 6px 0;
  color: #64748b;
}
.totals td:last-child {
  text-align: right;
  color: #202938;
  font-weight: 700;
}
.totals tr.total td {
  border-top: 2px solid #aeb8c5;
  padding-top: 10px;
  font-size: 14px;
  color: #111827;
  font-weight: 800;
}
.total-banner {
  color: #ffffff;
  border-radius: 6px;
  padding: 12px 14px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  font-weight: 800;
  margin: 10px 0 16px;
}
.total-banner span:last-child {
  font-size: 17px;
}
.qr-payment {
  display: flex;
  align-items: center;
  gap: 12px;
  border: 1px solid #dce5ef;
  background: #fcfdfe;
  border-radius: 8px;
  padding: 10px;
  margin: 12px 0 16px;
  break-inside: avoid;
}
.qr-payment img {
  width: 112px !important;
  height: 112px !important;
  image-rendering: pixelated;
  border-radius: 4px;
}
.qr-copy {
  font-size: 10px;
  color: #64748b;
}
.qr-copy strong {
  display: block;
  color: #202938;
  font-size: 11px;
  margin-bottom: 4px;
}
.qr-copy p { margin: 2px 0; }
.upi-highlight {
  font-family: monospace;
  font-weight: 700;
  color: #15945b;
}
.qr-payment-fallback {
  border: 1px dashed #cbd5e1;
  background: #f8fafc;
  border-radius: 6px;
  padding: 8px 12px;
  margin: 10px 0;
}
.signature {
  height: 55px;
  border-bottom: 1px solid #aab4c2;
  margin: 18px 0 5px;
}
.sign-label {
  text-align: center;
  font-size: 10px;
  color: #64748b;
}
.footer-note {
  border-top: 1px solid #e5eaf0;
  margin-top: 26px;
  padding-top: 12px;
  color: #8792a2;
  font-size: 9px;
  display: flex;
  justify-content: space-between;
  gap: 12px;
}
.agreement-copy {
  font-size: 11px;
  color: #4b5563;
  line-height: 1.7;
}
@media (max-width: 800px) {
  .document-container { padding: 0 16px 20px; }
  .doc-top { margin: 0 -16px 18px; padding: 18px 16px; grid-template-columns: 1fr; }
  .meta-grid { grid-template-columns: repeat(2, 1fr); }
  .parties, .bottom-grid { grid-template-columns: 1fr; }
}
@media print {
  body { background: #ffffff !important; }
  .document-container {
    max-width: none !important;
    min-height: 0 !important;
    border: 0 !important;
    box-shadow: none !important;
    padding: 0 10mm 10mm !important;
    margin: 0 !important;
  }
  .doc-top {
    margin: 0 -10mm 8mm !important;
    padding: 8mm 10mm !important;
    print-color-adjust: exact;
    -webkit-print-color-adjust: exact;
  }
  .items thead, .total-banner, .company-mark {
    print-color-adjust: exact;
    -webkit-print-color-adjust: exact;
  }
  @page { size: A4; margin: 10mm; }
}
</style>
</head>
<body>
<div class="document-container">
  <div class="doc-top">
    <div>
      <div class="company-logo">
        <div class="company-mark">${esc(data.business.mark || 'N')}</div>
        <div>
          <div class="company-name">${esc(data.business.name || 'Netgain Studio')}</div>
          <div class="company-sub">Digital Experiences · Technology · Growth</div>
        </div>
      </div>
      <p>${nl(data.business.address || '')}</p>
      <p>${esc(data.business.email || '')}${data.business.phone ? ` · ${esc(data.business.phone)}` : ''}</p>
    </div>
    <div>
      <div class="doc-title-row">
        <div>
          <h2 class="doc-title">${esc(docTitle)}</h2>
          <div class="company-sub">${esc(data.projectTitle || '')}</div>
        </div>
        ${isInvoice ? `
          <span class="status-badge ${data.payment?.isPaid ? 'paid' : ''}">
            ${data.payment?.isPaid ? 'PAID' : 'PAYMENT REQUEST'}
          </span>
        ` : ''}
      </div>
      <div class="doc-label">${isQuotation ? 'Quotation Prepared For' : isInvoice ? 'Billed To' : isSow ? 'Project Scope For' : 'Agreement Parties'}</div>
      <h3>${esc(data.client.company || data.client.name || 'Client Name')}</h3>
      <p>${nl(data.client.address || '')}</p>
      <p>${esc(data.client.email || '')}${data.client.phone ? ` · ${esc(data.client.phone)}` : ''}</p>
    </div>
  </div>

  ${metaGridHtml}
  ${partiesHtml}

  <div class="doc-title-row">
    <div>
      <h2 class="doc-title" style="font-size:16px;">${esc(data.projectTitle || 'Services & Deliverables')}</h2>
      <div class="company-sub">
        ${isQuotation ? 'Proposed Services & Investment' : isInvoice ? 'Services Rendered & Billed' : isSow ? 'Deliverables & Project Responsibilities' : 'Terms of Engagement'}
      </div>
    </div>
  </div>

  ${categoryLayout}

  <div class="footer-note">
    <span>${esc(data.business.name || 'Netgain Studio')} · ${esc(data.business.email || '')}</span>
    <span>${esc(data.docNumber)} · Official Netgain Studio Document</span>
  </div>
</div>
</body>
</html>`
}
