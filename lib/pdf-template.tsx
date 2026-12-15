import { readFileSync } from 'node:fs'
import { DocumentLayout } from './document-templates/layout'
import React from 'react'
import path from 'path'
import {
  Document, Page, Text, View, StyleSheet, Font, Image,
} from '@react-pdf/renderer'
import { resolveGstRate } from './gst-utils'

// Bundle document fonts so PDF text (including INR's rupee glyph) is portable.
Font.register({ family: 'NotoSans', fonts: [
  { src: path.join(process.cwd(), 'public/fonts/NotoSans-Regular.ttf'), fontWeight: 'normal' },
  { src: path.join(process.cwd(), 'public/fonts/NotoSans-Bold.ttf'), fontWeight: 'bold' },
] })

// Register cursive fonts for client e-signatures
Font.register({
  family: 'DancingScript',
  src: path.join(process.cwd(), 'public/fonts/DancingScript.ttf')
})
Font.register({
  family: 'AlexBrush',
  src: path.join(process.cwd(), 'public/fonts/AlexBrush.ttf')
})
Font.register({
  family: 'Sacramento',
  src: path.join(process.cwd(), 'public/fonts/Sacramento.ttf')
})

function getSignatureFontFamily(font?: string): 'AlexBrush' | 'Sacramento' | 'DancingScript' {
  if (font === 'AlexBrush') return 'AlexBrush'
  if (font === 'Sacramento') return 'Sacramento'
  return 'DancingScript'
}

// Types
export interface PdfItem {
  serviceName: string
  finalPrice: number
  discount?: number
  quantity?: number
  timeline?: string
  category?: string
  pricing_model?: string
  deliverables?: string[]
    tax?: number
}

export interface PdfPayload {
  docType: 'Quotation' | 'Invoice' | 'SOW' | 'Agreement' | 'PRD' | 'ProjectPlan' | 'MarketingReport'
  templateId?: string
  layout?: import('./document-templates/defaults').Layout
  templateFields?: Record<string, unknown>
  docNumber?: string
  date?: string
  validUntil?: string
  status?: string
  clientName: string
  companyName?: string
  projectTitle?: string
  clientInfo?: { business?: string; industry?: string; mobile?: string; gst?: string; address?: string; email?: string }
  companySettings?: { name?: string; email?: string; phone?: string; website?: string; gst?: string; address?: string; pan?: string; panNumber?: string; logo?: string; primaryColor?: string; secondaryColor?: string; accentColor?: string; signature?: string; stamp?: string; sigQuotation?: boolean; sigInvoice?: boolean; sigSow?: boolean; sigAgreement?: boolean }
  bankSettings?: { accountName?: string; accountNumber?: string; ifsc?: string; bank?: string; upiId?: string; qrCodeDataUrl?: string }
  founderSettings?: { name?: string; designation?: string; email?: string; phone?: string; signature?:string }
  docsSettings?: {
    tagline?: string
    quotationValidity?: string
    paymentTermsOneTime?: string
    paymentTermsMonthly?: string
    paymentSchedule?: string
    gstRate?: string
    extraTerms?: string
    invoiceTerms?: string
    invoiceNotes?: string
    invoicePaymentInstructions?: string
    invoiceFooter?: string
    invoiceAdditionalText?: string
    customTerms?: string
  }
  items?: PdfItem[]
  subtotal?: number
  adBudget?: number
  adBudgetPct?: number
  adBudgetFixed?: number
  adBudgetOverride?: boolean
  adBudgetBillThrough?: boolean
  discountTotal?: number
  grandTotal?: number
  fullProjectTotal?: number
  fullSubtotal?: number
  paymentScheduleId?: string
  paymentScheduleObj?: { name: string, points: { label: string, pct: number }[] } | null
  content?: string | string[]
  signatureDetails?: {
    clientName: string
    company?: string
    signatureType: 'drawn' | 'typed'
    signatureImage?: string
    signatureText?: string
    signatureFont?: string
    signedAt: string
    verificationId: string
  }
  paidAt?: string | null
  amountInWords?: string
}

// Formatters
const formatCurrency = (val?: number) => {
  if (val === undefined || isNaN(val)) return 'INR 0.00'
  return `INR ${new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(val)}`
}
const stripHtml = (html?: string) => html ? html.replace(/<[^>]*>?/gm, '') : ''

const MarkdownRenderer = ({ content, style }: { content?: string | string[], style?: any }) => {
  if (!content) return null;
  const contentStr = Array.isArray(content) ? content.join('\n') : content;
  const lines = contentStr.split('\n');
  return (
    <View style={{ flexDirection: 'column' }}>
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <View key={i} style={{ height: 5 }} />;
        // Skip raw markdown table separator rows (e.g. |---|---|)
        if (/^\|[\s\-:|]+\|$/.test(trimmed)) return null;

        let textStyle = { ...style, fontFamily: 'NotoSans', marginBottom: 3 };
        const isHeading = /^#{1,3}\s/.test(trimmed);
        let textLine = line;

        if (trimmed.startsWith('### ')) {
          textStyle = { ...textStyle, fontSize: (style?.fontSize || 9) + 0.5, fontWeight: 'bold', color: '#111827', marginTop: 5, marginBottom: 2 };
          textLine = trimmed.replace(/^###\s+/, '');
        } else if (trimmed.startsWith('## ')) {
          textStyle = { ...textStyle, fontSize: (style?.fontSize || 9) + 1.5, fontWeight: 'bold', color: '#111827', marginTop: 7, marginBottom: 3 };
          textLine = trimmed.replace(/^##\s+/, '');
        } else if (trimmed.startsWith('# ')) {
          textStyle = { ...textStyle, fontSize: (style?.fontSize || 9) + 3, fontWeight: 'bold', color: '#111827', marginTop: 8, marginBottom: 4 };
          textLine = trimmed.replace(/^#\s+/, '');
        }

        if (trimmed.startsWith('__QR_CODE__')) {
          const qrUrl = trimmed.replace('__QR_CODE__', '').replace(/__$/, '');
          return (
            <View key={i} style={{ marginTop: 8, marginBottom: 8 }}>
              <Image src={qrUrl} style={{ width: 90, height: 90 }} />
            </View>
          );
        }

        if (/^-{3,}$/.test(trimmed)) {
          return <View key={i} style={{ borderBottomWidth: 1, borderBottomColor: '#E5EAF0', marginVertical: 5 }} />;
        }

        if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
          const cells = trimmed.slice(1, -1).split('|').map(c => c.trim());
          const isTableHeader = /^\|[\s\-:|]+\|$/.test((lines[i + 1] || '').trim());
          return (
            <View key={i} wrap={false} minPresenceAhead={isTableHeader ? 40 : 0} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3, borderBottomWidth: 0.5, borderBottomColor: '#E5EAF0' }}>
              {cells.map((cell, cIdx) => (
                <Text key={cIdx} style={{ ...textStyle, flex: 1, paddingRight: 6, fontWeight: isTableHeader ? 'bold' : 'normal', marginBottom: 0 }}>{cell}</Text>
              ))}
            </View>
          );
        }

        let isList = false;
        if (textLine.trimStart().startsWith('- ')) {
          isList = true;
          textLine = `• ${textLine.trimStart().slice(2)}`;
        }

        const parts = textLine.split(/(\*\*.*?\*\*)/g);

        return (
          <Text key={i} minPresenceAhead={isHeading ? 45 : 0} orphans={2} widows={2} style={[textStyle, isList ? { paddingLeft: 10 } : {}]}>
            {parts.map((part, j) => {
              if (part.startsWith('**') && part.endsWith('**')) {
                return <Text key={j} style={{ fontWeight: 'bold', color: '#111827' }}>{part.slice(2, -2)}</Text>
              }
              return part;
            })}
          </Text>
        );
      })}
    </View>
  )
}
const getDocDate = (date?: string) => date || new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })

// PAID Stamp Overlay — rendered over invoice pages when paid
function PaidStamp({ paidAt }: { paidAt: string }) {
  return (
    <View style={{
      position: 'absolute',
      top: 100,
      right: 40,
      width: 110,
      height: 110,
      borderRadius: 55,
      borderWidth: 4,
      borderColor: '#DC2626',
      backgroundColor: 'rgba(220,38,38,0.06)',
      alignItems: 'center',
      justifyContent: 'center',
      transform: 'rotate(-12deg)',
    }}>
      <Text style={{ fontSize: 22, fontWeight: 'bold', color: '#DC2626', letterSpacing: 2, textTransform: 'uppercase' }}>PAID</Text>
      <Text style={{ fontSize: 6, color: '#DC2626', marginTop: 2, textAlign: 'center', lineHeight: 1.3, fontWeight: 'bold' }}>{paidAt}</Text>
    </View>
  )
}

function toAmountWords(num?: number, currency = 'INR'): string {
  if (num === undefined || isNaN(num) || !Number.isFinite(num)) return ''
  const n = Math.round(num)
  if (n === 0) return 'Zero Only'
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
  const currLabel = currency === 'INR' ? 'Rupees' : currency
  return `${currLabel} ${out.trim()} Only`
}

const NETGAIN_PAGE_GUTTER = 30

const netgainStyles = (brandColor: string, bannerBg: string) => StyleSheet.create({
  page: {
    backgroundColor: '#FFFFFF',
    fontFamily: 'NotoSans',
    fontSize: 8,
    color: '#1F2937',
    paddingTop: 24,
    paddingBottom: 42
  },
  docTop: {
    backgroundColor: bannerBg,
    borderBottomWidth: 3,
    borderBottomColor: brandColor,
    paddingHorizontal: NETGAIN_PAGE_GUTTER,
    paddingVertical: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  topLeft: {
    width: '53%',
    paddingRight: 14
  },
  topRight: {
    width: '45%',
    alignItems: 'flex-end',
    justifyContent: 'flex-start'
  },
  logoRow: {
    flexDirection: 'row',
    alignItems: 'center'
  },
  companyMark: {
    width: 34,
    height: 34,
    borderRadius: 6,
    backgroundColor: brandColor,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 9
  },
  companyMarkText: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 16
  },
  companyLogoImg: {
    height: 34,
    maxWidth: 84,
    objectFit: 'contain',
    marginRight: 9
  },
  companyName: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#111827'
  },
  companyTagline: {
    fontSize: 7.5,
    color: '#64748B',
    marginTop: 1
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    flexWrap: 'wrap',
    gap: 6
  },
  docTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#111827',
    textAlign: 'right'
  },
  statusBadge: {
    fontSize: 6.5,
    fontWeight: 'bold',
    paddingHorizontal: 6,
    paddingVertical: 2.5,
    borderRadius: 8,
    textTransform: 'uppercase'
  },
  statusPending: {
    backgroundColor: '#FEF3C7',
    color: '#92400E'
  },
  statusPaid: {
    backgroundColor: '#DCFCE7',
    color: '#166534',
    borderWidth: 1,
    borderColor: '#86EFAC'
  },
  metaGrid: {
    flexDirection: 'row',
    marginHorizontal: NETGAIN_PAGE_GUTTER,
    marginTop: 10,
    marginBottom: 11,
    justifyContent: 'space-between'
  },
  metaBox: {
    width: '23.5%',
    borderLeftWidth: 2.5,
    borderLeftColor: brandColor,
    paddingLeft: 6
  },
  metaLabel: {
    fontSize: 6.5,
    color: '#7B8798',
    textTransform: 'uppercase',
    fontWeight: 'bold',
    marginBottom: 2
  },
  metaValue: {
    fontSize: 8.5,
    fontWeight: 'bold',
    color: '#111827'
  },
  partiesRow: {
    flexDirection: 'row',
    marginHorizontal: NETGAIN_PAGE_GUTTER,
    marginBottom: 11,
    justifyContent: 'space-between'
  },
  partyBox: {
    width: '48.5%',
    borderWidth: 1,
    borderColor: '#E5EAF0',
    borderRadius: 6,
    padding: 8,
    backgroundColor: '#FAFCFF'
  },
  partyLabel: {
    fontSize: 6.5,
    fontWeight: 'bold',
    color: brandColor,
    textTransform: 'uppercase',
    marginBottom: 4
  },
  partyName: {
    fontSize: 9,
    fontWeight: 'bold',
    color: '#111827',
    marginBottom: 2
  },
  partyDetail: {
    fontSize: 7.5,
    color: '#64748B',
    lineHeight: 1.3
  },
  projectHeader: {
    marginHorizontal: NETGAIN_PAGE_GUTTER,
    marginBottom: 7
  },
  projectHeaderTitle: {
    fontSize: 10.5,
    fontWeight: 'bold',
    color: '#111827'
  },
  projectHeaderSub: {
    fontSize: 7.5,
    color: '#64748B',
    marginTop: 1
  },
  table: {
    marginHorizontal: NETGAIN_PAGE_GUTTER,
    marginBottom: 10
  },
  thRow: {
    flexDirection: 'row',
    backgroundColor: brandColor,
    paddingVertical: 5,
    paddingHorizontal: 0,
    borderRadius: 3
  },
  th: {
    fontSize: 7,
    fontWeight: 'bold',
    color: '#FFFFFF',
    textTransform: 'uppercase'
  },
  tr: {
    flexDirection: 'row',
    paddingVertical: 6,
    paddingHorizontal: 0,
    borderBottomWidth: 1,
    borderBottomColor: '#E5EAF0'
  },
  colNum: { width: '6%', textAlign: 'center' },
  colDesc: { width: '47%', paddingRight: 6 },
  colQty: { width: '9%', textAlign: 'center' },
  colPrice: { width: '18%', textAlign: 'right' },
  colAmount: { width: '20%', textAlign: 'right', paddingRight: 8 },
  itemName: {
    fontSize: 8,
    fontWeight: 'bold',
    color: '#1F2937'
  },
  itemDesc: {
    fontSize: 6.5,
    color: '#64748B',
    marginTop: 2,
    lineHeight: 1.3
  },
  bottomGrid: {
    flexDirection: 'row',
    marginHorizontal: NETGAIN_PAGE_GUTTER,
    justifyContent: 'space-between',
    marginTop: 4
  },
  bottomLeft: {
    width: '53%'
  },
  bottomRight: {
    width: '44%'
  },
  sectionTitle: {
    fontSize: 7,
    fontWeight: 'bold',
    color: brandColor,
    textTransform: 'uppercase',
    marginBottom: 3
  },
  sectionBody: {
    fontSize: 7,
    color: '#586578',
    lineHeight: 1.35,
    marginBottom: 8
  },
  totalsTable: {
    width: '100%',
    paddingHorizontal: 8
  },
  totalsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 2
  },
  totalsLabel: {
    fontSize: 7.5,
    color: '#64748B'
  },
  totalsVal: {
    fontSize: 7.5,
    color: '#202938',
    fontWeight: 'bold'
  },
  totalsGrandRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 4,
    marginTop: 2,
    borderTopWidth: 1.5,
    borderTopColor: '#AEB8C5'
  },
  totalsGrandLabel: {
    fontSize: 8.5,
    fontWeight: 'bold',
    color: '#111827'
  },
  totalsGrandVal: {
    fontSize: 9,
    fontWeight: 'bold',
    color: '#111827'
  },
  totalBanner: {
    backgroundColor: brandColor,
    borderRadius: 4,
    paddingVertical: 6,
    paddingHorizontal: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 5,
    marginBottom: 7
  },
  totalBannerLabel: {
    flex: 1,
    paddingRight: 5,
    fontSize: 7.5,
    fontWeight: 'bold',
    color: '#FFFFFF'
  },
  totalBannerVal: {
    textAlign: 'right',
    fontSize: 10.5,
    fontWeight: 'bold',
    color: '#FFFFFF'
  },
  qrCard: {
    borderWidth: 1,
    borderColor: '#DCE5EF',
    borderRadius: 5,
    padding: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FCFDFE',
    marginBottom: 7
  },
  qrImg: {
    width: 62,
    height: 62
  },
  qrTitle: {
    fontSize: 7.5,
    fontWeight: 'bold',
    color: '#1F2937',
    marginBottom: 2
  },
  qrText: {
    fontSize: 6.5,
    color: '#4B5563',
    lineHeight: 1.2
  },
  qrUpiHighlight: {
    fontSize: 6.5,
    fontWeight: 'bold',
    color: '#15945B'
  },
  signatureArea: {
    marginTop: 8
  },
  signatureLine: {
    borderBottomWidth: 1,
    borderBottomColor: '#AAB4C2',
    minHeight: 28,
    minWidth: 145,
    paddingHorizontal: 6,
    marginBottom: 3,
    justifyContent: 'flex-end',
    alignItems: 'center'
  },
  signatureImg: {
    height: 22,
    maxWidth: 110,
    objectFit: 'contain'
  },
  signatureLabel: {
    fontSize: 6.5,
    color: '#64748B',
    textAlign: 'center'
  },
  footerNote: {
    position: 'absolute',
    bottom: 14,
    left: NETGAIN_PAGE_GUTTER,
    right: NETGAIN_PAGE_GUTTER,
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: '#E5EAF0',
    paddingTop: 5
  },
  footerText: {
    fontSize: 6.5,
    color: '#8792A2'
  }
})

function StoredDocumentPdf({ payload }: { payload: PdfPayload }) {
  const isInvoice = payload.docType === 'Invoice'
  const isQuotation = payload.docType === 'Quotation'
  const isSow = payload.docType === 'SOW'
  const isAgreement = payload.docType === 'Agreement'
  const isGreen = isInvoice || isAgreement

  const brandColor = (payload.companySettings?.accentColor || (isGreen ? '#15945B' : '#2478ED'))
  const bannerBg = (isGreen ? '#EAF8F0' : '#EAF3FF')
  const st = netgainStyles(brandColor, bannerBg)

  const titleMap: Record<string, string> = {
    Quotation: 'QUOTATION',
    Invoice: 'TAX INVOICE',
    SOW: 'SCOPE OF WORK',
    Agreement: 'SERVICE AGREEMENT',
    PRD: 'PRODUCT REQUIREMENTS',
    MarketingReport: 'MARKETING REPORT'
  }
  const docTitle = titleMap[payload.docType] || (payload.docType || 'DOCUMENT').toUpperCase()

  const docNumber = payload.docNumber || (() => {
    if (payload.content && typeof payload.content === 'string') {
      const m = payload.content.match(/\*\*(?:Invoice Ref|Document Reference):\*\*\s*([^\n|*]+)/i)
      if (m && m[1]) return m[1].trim()
    }
    const cat = (payload.docType || 'DOC').substring(0, 3).toUpperCase()
    const cleanClient = (payload.clientName || 'CLIENT')
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .toUpperCase()
      .substring(0, 10)
      .replace(/-+$/, '') || 'CLIENT'
    return `${cat}-${new Date().getFullYear()}-${cleanClient}`
  })()

  const formatDocDate = (val?: string) => {
    if (!val) return new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    const d = new Date(val)
    if (!isNaN(d.getTime()) && (val.includes('-') || val.includes('/') || val.includes(','))) {
      return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    }
    return val
  }

  const issueDateStr = formatDocDate(payload.date)

  const computedItemsSub = (payload.items || []).reduce((acc, it) => acc + ((Number(it.finalPrice) || 0) * (Number(it.quantity) || 1)), 0)
  const subtotal = payload.subtotal !== undefined && payload.subtotal !== null ? Number(payload.subtotal) : computedItemsSub
  const discountTotal = Number(payload.discountTotal) || 0
  const taxableAmount = Math.max(0, subtotal - discountTotal)
  const rawGstVal = payload.docsSettings?.gstRate
  const gstRate = resolveGstRate(rawGstVal, 18)
  const computedGstAmount = Math.round((taxableAmount * gstRate / 100) * 100) / 100
  const hasExplicitGrandTotal = payload.grandTotal !== undefined && payload.grandTotal !== null
  const grandTotal = hasExplicitGrandTotal ? Number(payload.grandTotal) : (taxableAmount + computedGstAmount)
  const gstAmount = hasExplicitGrandTotal
    ? Math.max(0, Math.round((grandTotal - taxableAmount) * 100) / 100)
    : computedGstAmount
  const effectiveGstPct = (hasExplicitGrandTotal && gstAmount === 0) ? 0 : gstRate
  const advanceAmount = isQuotation ? Math.round(grandTotal * 0.3) : 0
  const amountWords = payload.amountInWords || toAmountWords(grandTotal, 'INR')

  // Extract UPI QR code if available
  const qrCodeUrl = payload.bankSettings?.qrCodeDataUrl || (() => {
    if (typeof payload.content === 'string' && payload.content.includes('__QR_CODE__')) {
      const m = payload.content.match(/__QR_CODE__([^_]+)__/)
      if (m && m[1]) return m[1]
    }
    return ''
  })()

  const rawValidity = payload.validUntil || (isInvoice ? (payload.docsSettings?.invoiceTerms?.match(/\d+\s*days/i)?.[0] || '10 Days') : (payload.docsSettings?.quotationValidity || '14 Days'))

  const validityStr = isInvoice
    ? (payload.validUntil ? formatDocDate(rawValidity) : String(rawValidity))
    : isQuotation
      ? (payload.validUntil ? formatDocDate(payload.validUntil) : (/days/i.test(String(rawValidity)) ? String(rawValidity) : `${rawValidity} Days`))
      : (payload.validUntil || 'As agreed')

  const items = payload.items || []
  const company = payload.companySettings || {}
  const bank = payload.bankSettings || {}
  const founder = payload.founderSettings || {}
  const docs = payload.docsSettings || {}

  // Keep standard terms and totals together. Allow lengthy custom clauses to
  // flow onto the next page instead of overflowing the printable area.
  const termsLines = [docs.paymentTermsOneTime || docs.paymentSchedule, docs.customTerms || docs.extraTerms, docs.invoiceNotes]
    .reduce((count, block) => count + String(block || '').split('\n')
      .reduce((n, line) => n + Math.max(1, Math.ceil(line.length / 55)), 0), 0)

  const showCompanySig = (() => {
    if (isQuotation && company.sigQuotation === false) return false
    if (isInvoice && company.sigInvoice === false) return false
    if (isSow && company.sigSow === false) return false
    if (isAgreement && company.sigAgreement === false) return false
    return true
  })()

  return (
    <Document>
      <Page size="A4" style={st.page}>
        {/* Top Header Banner */}
        <View style={st.docTop}>
          <View style={st.topLeft}>
            <View style={st.logoRow}>
              {company.logo ? (
                <Image src={company.logo} style={st.companyLogoImg} />
              ) : (
                <View style={st.companyMark}>
                  <Text style={st.companyMarkText}>{(company.name || 'N').charAt(0).toUpperCase()}</Text>
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={st.companyName}>{company.name || 'Netgain Studio'}</Text>
                <Text style={st.companyTagline}>{docs.tagline || 'Your Growth Partner, Powered by AI'}</Text>
              </View>
            </View>
          </View>

          <View style={st.topRight}>
            <View style={st.titleRow}>
              <Text style={st.docTitle}>{docTitle}</Text>
              {isInvoice && (
                <Text style={[st.statusBadge, payload.paidAt ? st.statusPaid : st.statusPending]}>
                  {payload.paidAt ? 'PAID' : 'PAYMENT REQUEST'}
                </Text>
              )}
            </View>
          </View>
        </View>

        {/* Metadata 4-Column Grid */}
        <View style={st.metaGrid}>
          <View style={st.metaBox}>
            <Text style={st.metaLabel}>{isSow || isAgreement ? 'Document No.' : `${payload.docType} No.`}</Text>
            <Text style={st.metaValue}>{docNumber}</Text>
          </View>
          <View style={st.metaBox}>
            <Text style={st.metaLabel}>Issue Date</Text>
            <Text style={st.metaValue}>{issueDateStr}</Text>
          </View>
          <View style={st.metaBox}>
            <Text style={st.metaLabel}>{isInvoice ? 'Due Date' : isQuotation ? 'Valid Until' : 'Timeline'}</Text>
            <Text style={st.metaValue}>{validityStr}</Text>
          </View>
          <View style={st.metaBox}>
            <Text style={st.metaLabel}>Total Amount</Text>
            <Text style={[st.metaValue, { color: brandColor }]}>{formatCurrency(grandTotal)}</Text>
          </View>
        </View>

        {/* Parties Cards */}
        <View style={st.partiesRow} wrap={false}>
          <View style={st.partyBox}>
            <Text style={st.partyLabel}>Prepared by</Text>
            <Text style={st.partyName}>{company.name || 'Netgain Studio'}</Text>
            <Text style={st.partyDetail}>{company.address || 'Vijayawada, Andhra Pradesh, India'}</Text>
            <Text style={st.partyDetail}>{company.email || 'mail.netgain@gmail.com'}{company.phone ? ` · ${company.phone}` : ''}</Text>
            {company.gst ? <Text style={st.partyDetail}>GSTIN: {company.gst}</Text> : null}
            {company.panNumber ? <Text style={st.partyDetail}>PAN: {company.panNumber}</Text> : null}
          </View>
          <View style={st.partyBox}>
            <Text style={st.partyLabel}>{isInvoice ? 'Billed to / Client' : 'Prepared for'}</Text>
            <Text style={st.partyName}>{payload.companyName || payload.clientName || 'Client'}</Text>
            {payload.companyName && payload.clientName && payload.companyName !== payload.clientName ? (
              <Text style={st.partyDetail}>Attn: {payload.clientName}</Text>
            ) : null}
            {payload.clientInfo?.address ? <Text style={st.partyDetail}>{payload.clientInfo.address}</Text> : null}
            {payload.clientInfo?.business ? <Text style={st.partyDetail}>{payload.clientInfo.business}</Text> : null}
            {payload.clientInfo?.email || payload.clientInfo?.mobile ? (
              <Text style={st.partyDetail}>
                {payload.clientInfo?.email || ''}
                {payload.clientInfo?.email && payload.clientInfo?.mobile ? ' · ' : ''}
                {payload.clientInfo?.mobile || ''}
              </Text>
            ) : null}
            {payload.clientInfo?.gst ? <Text style={st.partyDetail}>GSTIN: {payload.clientInfo.gst}</Text> : null}
          </View>
        </View>

        {/* Project Header */}
        <View style={st.projectHeader} minPresenceAhead={55}>
          <Text style={st.projectHeaderTitle}>{payload.projectTitle || 'Digital Engineering & Growth Services'}</Text>
          <Text style={st.projectHeaderSub}>
            {isQuotation ? 'Proposed services and investment' : isInvoice ? 'Services delivered / billed' : isSow ? 'Deliverables and project responsibilities' : 'Terms of engagement'}
          </Text>
        </View>

        {/* Line Items Table */}
        {items.length > 0 ? (
          <View style={st.table}>
            <View style={st.thRow} wrap={false} minPresenceAhead={32}>
              <Text style={[st.th, st.colNum]}>#</Text>
              <Text style={[st.th, st.colDesc]}>Item name & description</Text>
              <Text style={[st.th, st.colQty]}>Qty</Text>
              <Text style={[st.th, st.colPrice]}>Unit price</Text>
              <Text style={[st.th, st.colAmount]}>Amount</Text>
            </View>
            {items.map((item, idx) => (
              <View key={idx} style={st.tr} wrap={false}>
                <Text style={[st.colNum, { fontSize: 7, color: '#64748B' }]}>{String(idx + 1).padStart(2, '0')}</Text>
                <View style={st.colDesc}>
                  <Text style={st.itemName}>{item.serviceName}</Text>
                  {item.deliverables && item.deliverables.length > 0 ? (
                    <Text style={st.itemDesc}>{item.deliverables.join(' · ')}</Text>
                  ) : null}
                </View>
                <Text style={[st.colQty, { fontSize: 7.5 }]}>{item.quantity || 1}</Text>
                <Text style={[st.colPrice, { fontSize: 7.5 }]}>{formatCurrency(item.finalPrice)}</Text>
                <Text style={[st.colAmount, { fontSize: 8, fontWeight: 'bold' }]}>
                  {formatCurrency((Number(item.finalPrice) || 0) * (Number(item.quantity) || 1))}
                </Text>
              </View>
            ))}
          </View>
        ) : null}

        {/* Content markdown: render for SOW / Agreement / PRD / Marketing OR when no line items exist */}
        {(isSow || isAgreement || payload.docType === 'PRD' || payload.docType === 'MarketingReport' || items.length === 0) && payload.content ? (
          <View style={{ marginHorizontal: NETGAIN_PAGE_GUTTER, marginBottom: 12 }}>
            <MarkdownRenderer content={payload.content} style={{ fontSize: 7.5, lineHeight: 1.4, color: '#334155', textAlign: isSow ? 'left' : undefined }} />
          </View>
        ) : null}

        {/* Bottom Grid */}
        <View style={st.bottomGrid} wrap={termsLines > 45}>
          {/* Left Column: Terms, Bank Wire, Notes */}
          <View style={st.bottomLeft}>
            {/* Payment terms */}
            <Text style={st.sectionTitle}>Payment Terms</Text>
            <Text style={st.sectionBody}>
              {docs.paymentTermsOneTime || docs.paymentSchedule || '50% advance to begin, 50% balance on final delivery'}
            </Text>
            {isQuotation && advanceAmount > 0 ? (
              <Text style={[st.sectionBody, { fontWeight: 'bold', color: '#111827', marginTop: -4 }]}>
                Suggested advance (30%): {formatCurrency(advanceAmount)}
              </Text>
            ) : null}

            {/* Direct Bank Wire Details for Invoices */}
            {isInvoice && bank.accountNumber ? (
              <View style={{ marginBottom: 8 }} wrap={false}>
                <Text style={st.sectionTitle}>Direct Bank Wire / NEFT Transfer</Text>
                <Text style={st.sectionBody}>
                  Bank: {bank.bank || 'Bank Transfer'}{'\n'}
                  Account Name: {bank.accountName || company.name || 'Netgain Studio'}{'\n'}
                  Account Number: {bank.accountNumber}{'\n'}
                  IFSC Code: {bank.ifsc || ''}
                </Text>
              </View>
            ) : null}

            {/* Terms and conditions */}
            <Text style={st.sectionTitle} minPresenceAhead={24}>Terms & Conditions</Text>
            <Text style={st.sectionBody}>
              {docs.customTerms || docs.extraTerms || 'Quotation validity: 15 days from issue date.\nWork outside the agreed scope will be quoted separately.\nThird-party services, hosting and paid plugins are billed at actuals.\nFinal source files / handover after full payment.'}
            </Text>

            {/* Notes */}
            {docs.invoiceNotes ? (
              <View>
                <Text style={st.sectionTitle} minPresenceAhead={24}>Additional Notes</Text>
                <Text style={st.sectionBody}>{docs.invoiceNotes}</Text>
              </View>
            ) : null}
          </View>

          {/* Right Column: Totals, Total Banner, UPI QR Code, Words, Signature */}
          <View style={st.bottomRight}>
            <View style={st.totalsTable} wrap={false} minPresenceAhead={36}>
              <View style={st.totalsRow}>
                <Text style={st.totalsLabel}>Subtotal</Text>
                <Text style={st.totalsVal}>{formatCurrency(subtotal)}</Text>
              </View>
              {discountTotal > 0 ? (
                <View style={st.totalsRow}>
                  <Text style={st.totalsLabel}>Discount</Text>
                  <Text style={[st.totalsVal, { color: '#DC2626' }]}>- {formatCurrency(discountTotal)}</Text>
                </View>
              ) : null}
              {(effectiveGstPct > 0 || gstAmount > 0) ? (
                <>
                  <View style={st.totalsRow}>
                    <Text style={st.totalsLabel}>Taxable Amount</Text>
                    <Text style={st.totalsVal}>{formatCurrency(taxableAmount)}</Text>
                  </View>
                  <View style={st.totalsRow}>
                    <Text style={st.totalsLabel}>GST ({effectiveGstPct}%)</Text>
                    <Text style={st.totalsVal}>{formatCurrency(gstAmount)}</Text>
                  </View>
                </>
              ) : null}
              <View style={st.totalsGrandRow}>
                <Text style={st.totalsGrandLabel}>Total Payable (INR)</Text>
                <Text style={st.totalsGrandVal}>{formatCurrency(grandTotal)}</Text>
              </View>
            </View>

            {/* Total Banner */}
            <View style={st.totalBanner} wrap={false}>
              <Text style={st.totalBannerLabel}>
                {isInvoice ? 'Total Due Amount' : isQuotation ? 'Quotation Total' : isSow ? 'Contract Value' : 'Agreement Value'}
              </Text>
              <Text style={st.totalBannerVal}>{formatCurrency(grandTotal)}</Text>
            </View>

            {/* UPI QR Payment Box (for Invoices) */}
            {isInvoice && bank.upiId ? (
              <View style={st.qrCard} wrap={false}>
                {qrCodeUrl ? (
                  <Image src={qrCodeUrl} style={st.qrImg} />
                ) : (
                  <View style={[st.qrImg, { backgroundColor: '#F3F4F6', justifyContent: 'center', alignItems: 'center' }]}>
                    <Text style={{ fontSize: 6, color: '#64748B' }}>QR</Text>
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text style={st.qrTitle}>Scan to pay via UPI</Text>
                  <Text style={st.qrText}>Payee: {bank.accountName || company.name}</Text>
                  <Text style={[st.qrText, st.qrUpiHighlight]}>UPI ID: {bank.upiId}</Text>
                  <Text style={st.qrText}>Amount: {formatCurrency(grandTotal)}</Text>
                  <Text style={st.qrText}>Invoice: {docNumber}</Text>
                </View>
              </View>
            ) : null}

            {/* Amount in words */}
            <View style={{ marginTop: 4, marginBottom: 8 }} wrap={false}>
              <Text style={st.sectionTitle}>Amount in words</Text>
              <Text style={{ fontSize: 7.5, fontWeight: 'bold', color: '#111827' }}>{amountWords}</Text>
            </View>

            {/* Unsigned Company Signature inside bottomRight */}
            {showCompanySig && !payload.signatureDetails ? (
              <View style={st.signatureArea} wrap={false}>
                <View style={{ alignItems: 'flex-end' }}>
                  <View style={st.signatureLine}>
                    {company.signature ? (
                      <Image src={company.signature} style={st.signatureImg} />
                    ) : null}
                  </View>
                  <Text style={st.signatureLabel}>
                    {founder.name ? `${founder.name} (${founder.designation || 'Authorised Signatory'})` : 'For Netgain Studio'} · Authorised Signatory
                  </Text>
                </View>
              </View>
            ) : null}
          </View>
        </View>

        {/* Full-Width Dual Signature Block when Client Signed */}
        {payload.signatureDetails ? (
          <View
            style={{
              marginHorizontal: NETGAIN_PAGE_GUTTER,
              marginTop: 6,
              paddingTop: 6,
              borderTopWidth: 1,
              borderTopColor: '#E5E7EB',
              flexDirection: 'row',
              justifyContent: showCompanySig ? 'space-between' : 'flex-end',
              alignItems: 'flex-end',
              gap: 20
            }}
            wrap={false}
          >
            {showCompanySig ? (
              <View style={{ alignItems: 'flex-start', width: 220 }}>
                <View style={[st.signatureLine, { width: 155, minHeight: 22 }]}>
                  {company.signature ? (
                    <Image src={company.signature} style={{ height: 19, maxWidth: 105, objectFit: 'contain' }} />
                  ) : null}
                </View>
                <Text style={[st.signatureLabel, { textAlign: 'left' }]}>
                  {founder.name ? `${founder.name} (${founder.designation || 'Authorised Signatory'})` : 'For Netgain Studio'} · Authorised Signatory
                </Text>
              </View>
            ) : null}
            <View style={{ alignItems: 'flex-end', width: 235 }}>
              <View style={[st.signatureLine, { width: 165, minHeight: 22, alignItems: 'center', justifyContent: 'flex-end' }]}>
                {payload.signatureDetails.signatureImage ? (
                  <Image src={payload.signatureDetails.signatureImage} style={{ height: 19, maxWidth: 105, objectFit: 'contain' }} />
                ) : payload.signatureDetails.signatureText ? (
                  <Text
                    style={{
                      fontFamily: getSignatureFontFamily(payload.signatureDetails.signatureFont),
                      fontSize: 16,
                      color: '#111827',
                      marginBottom: 1
                    }}
                  >
                    {payload.signatureDetails.signatureText}
                  </Text>
                ) : null}
              </View>
              <Text style={[st.signatureLabel, { fontWeight: 'bold', color: '#111827', textAlign: 'right' }]}>
                Signed by: {payload.signatureDetails.clientName}
                {payload.signatureDetails.company ? ` (${payload.signatureDetails.company})` : ''}
              </Text>
              <Text style={[st.signatureLabel, { textAlign: 'right' }]}>
                Verified: {payload.signatureDetails.signedAt} · ID: {payload.signatureDetails.verificationId}
              </Text>
            </View>
          </View>
        ) : null}

        {/* Fixed Footer Note */}
        <View style={st.footerNote} fixed>
          <Text style={st.footerText}>{company.name || 'Netgain Studio'} · {company.email || 'mail.netgain@gmail.com'}</Text>
          <Text style={st.footerText} render={({ pageNumber, totalPages }) => `${docNumber} · Page ${pageNumber} of ${totalPages} · Netgain Studio`} />
        </View>

        {payload.paidAt ? <PaidStamp paidAt={payload.paidAt} /> : null}
      </Page>
    </Document>
  )
}

// Base Layout Switcher
export function NbosDocument({ payload }: { payload: PdfPayload }) {
  if (['Quotation','Invoice','SOW','Agreement'].includes(payload.docType)
    && !payload.templateFields?.legacyContent && !payload.templateFields?.legacyIssued) {
    const c = payload.companySettings
    return <Document title={[payload.docType,payload.docNumber].filter(Boolean).join(' ')} author={c?.name}>
      <Page size="A4" style={{fontFamily:'NotoSans',paddingTop:32,paddingBottom:56,paddingHorizontal:36,backgroundColor:'#fff'}}>
        <DocumentLayout payload={payload} layout={payload.layout} primitives={{View,Text,Image}}
          logo={'data:image/png;base64,'+readFileSync(path.join(process.cwd(),'public/icon-192.png')).toString('base64')} />
        <View fixed style={{position:'absolute',left:36,right:36,bottom:22,borderTopWidth:0.6,borderTopColor:'#d2dce9',paddingTop:6,
          flexDirection:'row',justifyContent:'space-between',fontSize:8,color:'#465870'}}>
          <Text style={{maxWidth:360}}>{(payload.docType==='Invoice' && payload.docsSettings?.invoiceFooter) || [c?.email,c?.phone,c?.website].filter(Boolean).join('   |   ')}</Text>
          <Text render={({pageNumber,totalPages})=>[payload.docNumber,pageNumber+' / '+totalPages].filter(Boolean).join('   ·   ')}/>
        </View>
      </Page>
    </Document>
  }
  // Published records without archived bytes and other Markdown-based documents
  // still need the original text renderer. It is never a selectable template.
  return <StoredDocumentPdf payload={payload} />
}
