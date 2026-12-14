import React from 'react'
import path from 'path'
import {
  Document, Page, Text, View, StyleSheet, Font, Image,
} from '@react-pdf/renderer'
import { resolveGstRate } from './gst-utils'
import { StudioDocumentPdf } from './studio-document-pdf'
import { StudioNarrativePdf } from './studio-narrative-pdf'
import { allocateMilestones, isStudioTemplate } from './document-templates/studio-layout'
import { isRefreshedClassic, splitClassicTable } from './document-templates/classic-refresh'
import { guideNarrativeSections } from './document-templates/narrative-layout'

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
  quantity?: number
  timeline?: string
  category?: string
  pricing_model?: string
  deliverables?: string[]
    tax?: number
}

export interface PdfPayload {
  docType: 'Quotation' | 'Invoice' | 'SOW' | 'Agreement' | 'PRD' | 'ProjectPlan' | 'MarketingReport'
  templateId?: 'modern' | 'corporate' | 'minimal' | 'elegant' | string
  templateFields?: Record<string, unknown>
  docNumber?: string
  date?: string
  validUntil?: string
  status?: string
  clientName: string
  companyName?: string
  projectTitle?: string
  clientInfo?: { business?: string; industry?: string; mobile?: string; gst?: string; address?: string; email?: string }
  companySettings?: { name?: string; email?: string; phone?: string; website?: string; gst?: string; address?: string; panNumber?: string; logo?: string; primaryColor?: string; secondaryColor?: string; accentColor?: string; signature?: string; stamp?: string; sigQuotation?: boolean; sigInvoice?: boolean; sigSow?: boolean; sigAgreement?: boolean }
  bankSettings?: { accountName?: string; accountNumber?: string; ifsc?: string; bank?: string; upiId?: string; qrCodeDataUrl?: string }
  founderSettings?: { name?: string; designation?: string; email?: string; phone?: string }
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

export function NetgainDocumentPdf({ payload }: { payload: PdfPayload }) {
  const refined = isRefreshedClassic(payload.templateId)
  const isInvoice = payload.docType === 'Invoice'
  const isQuotation = payload.docType === 'Quotation'
  const isSow = payload.docType === 'SOW'
  const isAgreement = payload.docType === 'Agreement'
  const isGreen = isInvoice || isAgreement
  const isMinimal = payload.templateId === 'quotation-minimal'

  const brandColor = isMinimal ? '#1E293B' : (payload.companySettings?.accentColor || (isGreen ? '#15945B' : '#2478ED'))
  const bannerBg = isMinimal ? '#F8FAFC' : (isGreen ? '#EAF8F0' : '#EAF3FF')
  const st = netgainStyles(brandColor, bannerBg)

  const titleMap: Record<string, string> = {
    Quotation: 'QUOTATION',
    Invoice: 'TAX INVOICE',
    SOW: 'SCOPE OF WORK',
    Agreement: 'SERVICE AGREEMENT',
    PRD: 'PRODUCT REQUIREMENTS',
    MarketingReport: 'MARKETING REPORT'
  }
  const docTitle = refined && isInvoice && !payload.companySettings?.gst?.trim() ? 'INVOICE'
    : refined && isAgreement && typeof payload.templateFields?.agreementType === 'string' && payload.templateFields.agreementType.trim() ? payload.templateFields.agreementType.toUpperCase()
    : titleMap[payload.docType] || (payload.docType || 'DOCUMENT').toUpperCase()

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
  const fields = payload.templateFields || {}
  const paid = Boolean(payload.paidAt || (refined && isInvoice && String(payload.status).toLowerCase() === 'paid'))
  const draft = refined && (!payload.status || payload.status.toLowerCase()==='draft') && fields.isPublished!==true
  const milestones = refined && isQuotation ? allocateMilestones(grandTotal,payload.paymentScheduleObj?.points) : []
  const chosenTerms = docs.customTerms || docs.extraTerms || ''
  const printedTerms = milestones.length
    ? chosenTerms.split('\n').filter(line=>!/^(?:one-time services:|monthly recurring services:)/i.test(line.trim())&&!/%.*[Aa]dvance|[Aa]dvance.*%/.test(line)).join('\n').trim()
    : chosenTerms
  const narrative = refined && (isSow || isAgreement) ? guideNarrativeSections(isSow?'SOW':'Agreement',fields,items,chosenTerms) : []
  const tablePages = refined ? splitClassicTable(items) : [items]
  const invoiceSource = refined && isInvoice && typeof fields.sourceQuotationRef==='string' ? fields.sourceQuotationRef : ''
  const milestoneLabel = refined && isInvoice && typeof fields.paymentScheduleEntry==='string' ? fields.paymentScheduleEntry : ''
  const paymentInstructions = isInvoice ? (typeof fields.invoicePaymentInstructions==='string' && fields.invoicePaymentInstructions.trim() ? fields.invoicePaymentInstructions : docs.invoicePaymentInstructions || '') : ''
  const paymentCopy = isInvoice ? (docs.invoiceTerms || paymentInstructions) : (docs.paymentTermsOneTime || '')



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
      <Page size="A4" style={refined ? [st.page, {paddingTop:12}] : st.page}>
        {/* Top Header Banner */}
        <View style={refined ? [st.docTop, {marginTop:-12,paddingVertical:12}] : st.docTop}>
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
                <Text style={[st.statusBadge, paid ? st.statusPaid : st.statusPending]}>
                  {paid ? 'PAID' : draft ? 'DRAFT' : 'PAYMENT REQUEST'}
                </Text>
              )}
            </View>
          </View>
        </View>

        {/* Metadata 4-Column Grid */}
        <View style={st.metaGrid}>
          <View style={st.metaBox}>
            <Text style={st.metaLabel}>{isSow || isAgreement ? 'Document No.' : `${payload.docType} No.`}</Text>
            <Text style={st.metaValue}>{docNumber}{draft && !isInvoice ? ' · DRAFT' : ''}</Text>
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

        {invoiceSource || milestoneLabel ? (
          <Text style={[st.sectionBody,{marginHorizontal:NETGAIN_PAGE_GUTTER,marginBottom:8}]}>
            {[invoiceSource ? `Quotation: ${invoiceSource}` : '',milestoneLabel].filter(Boolean).join(' · ')}
          </Text>
        ) : null}

        {/* The refined layout repeats the original header on each line-item page. */}
        {items.length > 0 && !(refined && (isSow || isAgreement)) ? tablePages.map((page,pageIndex)=>(
          <View key={pageIndex} break={pageIndex>0} style={refined && pageIndex>0 ? [st.table,{paddingTop:12}] : st.table}>
            {pageIndex>0 ? <Text style={st.sectionBody}>{docNumber} · line items continued</Text> : null}
            <View style={st.thRow} wrap={false} minPresenceAhead={32}>
              <Text style={[st.th, st.colNum]}>#</Text>
              <Text style={[st.th, st.colDesc]}>Item name &amp; description</Text>
              <Text style={[st.th, st.colQty]}>Qty</Text>
              <Text style={[st.th, st.colPrice]}>Unit price</Text>
              <Text style={[st.th, st.colAmount]}>Amount</Text>
            </View>
            {page.map((item, idx) => (
              <View key={idx} style={st.tr} wrap={refined && (item.deliverables || []).join(' ').length > 900}>
                <Text style={[st.colNum, { fontSize: 7, color: '#64748B' }]}>{String(tablePages.slice(0,pageIndex).reduce((sum,p)=>sum+p.length,0) + idx + 1).padStart(2,'0')}</Text>
                <View style={st.colDesc}>
                  <Text style={st.itemName}>{item.serviceName}</Text>
                  {item.deliverables?.length ? <Text style={st.itemDesc}>{item.deliverables.join(' · ')}</Text> : null}
                </View>
                <Text style={[st.colQty, { fontSize: 7.5 }]}>{item.quantity || 1}</Text>
                <Text style={[st.colPrice, { fontSize: 7.5 }]}>{formatCurrency(item.finalPrice)}</Text>
                <Text style={[st.colAmount, { fontSize: 8, fontWeight: 'bold' }]}>{formatCurrency((Number(item.finalPrice) || 0) * (Number(item.quantity) || 1))}</Text>
              </View>
            ))}
          </View>
        )) : null}

        {refined && (isSow || isAgreement) ? (
          <View style={{marginHorizontal:NETGAIN_PAGE_GUTTER,marginBottom:11}}>
            {fields.quotationRef || fields.sowRef ? <Text style={st.sectionBody}>{[typeof fields.quotationRef==='string' && fields.quotationRef ? `Quotation: ${fields.quotationRef}`:'',typeof fields.sowRef==='string' && fields.sowRef ? `Scope of Work: ${fields.sowRef}`:''].filter(Boolean).join(' · ')}</Text>:null}
            {narrative.map((section,index)=><View key={section.title} style={{marginBottom:4}}>
              <Text style={[st.sectionTitle,{color:brandColor}]} minPresenceAhead={20}>{isAgreement?`${index+1}. `:''}{section.title}</Text>
              {section.lines.map((line,n)=><Text key={n} style={st.sectionBody} orphans={2} widows={2}>{line}</Text>)}
            </View>)}
          </View>
        ) : ((isSow || isAgreement || payload.docType === 'PRD' || payload.docType === 'MarketingReport' || items.length === 0) && payload.content ? (
          <View style={{ marginHorizontal: NETGAIN_PAGE_GUTTER, marginBottom: 12 }}>
            <MarkdownRenderer content={payload.content} style={{ fontSize: 7.5, lineHeight: 1.4, color: '#334155', textAlign: isSow ? 'left' : undefined }} />
          </View>
        ) : null)}

        {/* Bottom Grid */}
        <View style={st.bottomGrid} wrap={refined || termsLines > 45}>
          {/* Left Column: Terms, Bank Wire, Notes */}
          <View style={st.bottomLeft}>
            {refined ? (
              <>{!isSow && !isAgreement ? (
                <>{milestones.length || paymentCopy ? <><Text style={st.sectionTitle}>Payment terms</Text>
                  {milestones.length ? milestones.map((m,n)=><Text key={n} style={st.sectionBody}>{m.label} ({m.pct}%): {formatCurrency(m.amount)}</Text>)
                    : <Text style={st.sectionBody}>{paymentCopy}</Text>}</> : null}
                  {paymentInstructions && paymentInstructions!==paymentCopy && !paid ? <Text style={st.sectionBody}>{paymentInstructions}</Text> : null}
                  {printedTerms && printedTerms !== docs.invoiceTerms ? <><Text style={st.sectionTitle}>Additional terms</Text><Text style={st.sectionBody}>{printedTerms}</Text></> : null}
                </>
              ) : null}</>
            ) : (
              <><Text style={st.sectionTitle}>Payment Terms</Text><Text style={st.sectionBody}>{docs.paymentTermsOneTime || docs.paymentSchedule || '50% advance to begin, 50% balance on final delivery'}</Text>
                {isQuotation && advanceAmount > 0 ? <Text style={[st.sectionBody, {fontWeight:'bold',color:'#111827',marginTop:-4}]}>Suggested advance (30%): {formatCurrency(advanceAmount)}</Text> : null}
              </>
            )}

            {isInvoice && bank.accountNumber && (!refined || !paid) ? (
              <View style={{marginBottom:8}} wrap={false}>
                <Text style={st.sectionTitle}>Direct Bank Wire / NEFT Transfer</Text>
                <Text style={st.sectionBody}>Bank: {bank.bank || 'Bank Transfer'}{'\n'}Account Name: {bank.accountName || company.name || 'Netgain Studio'}{'\n'}Account Number: {bank.accountNumber}{'\n'}IFSC Code: {bank.ifsc || ''}</Text>
              </View>
            ) : null}
            {!refined ? <><Text style={st.sectionTitle} minPresenceAhead={24}>Terms &amp; Conditions</Text>
              <Text style={st.sectionBody}>{chosenTerms || 'Quotation validity: 15 days from issue date.\nWork outside the agreed scope will be quoted separately.\nThird-party services, hosting and paid plugins are billed at actuals.\nFinal source files / handover after full payment.'}</Text></> : null}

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
                {isInvoice ? (refined && paid ? 'Balance Due' : 'Total Due Amount') : isQuotation ? 'Quotation Total' : isSow ? 'Contract Value' : 'Agreement Value'}
              </Text>
              <Text style={st.totalBannerVal}>{formatCurrency(refined && paid ? 0 : grandTotal)}</Text>
            </View>

            {/* UPI QR Payment Box (for Invoices) */}
            {isInvoice && bank.upiId && (!refined || !paid) ? (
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
  const tid = payload.templateId || 'modern'
  if (isStudioTemplate(tid) && (payload.docType === 'Quotation' || payload.docType === 'Invoice')) return <StudioDocumentPdf payload={payload} />
  if (isStudioTemplate(tid) && (payload.docType === 'SOW' || payload.docType === 'Agreement')) return <StudioNarrativePdf payload={payload} />
  
  // If user explicitly picked an old theme name that is not a Netgain system template, preserve it:
  if (tid === 'corporate') return <CorporateTemplate payload={payload} />
  if (tid === 'minimal') return <MinimalTemplate payload={payload} />
  if (tid === 'elegant') return <LuxuryTemplate payload={payload} />
  
  // Otherwise, all standard Netgain templates (quotation-classic-blue, invoice-upi-payment, sow-professional, agreement-standard, quotation-minimal, modern, default)
  // render the exact Netgain Document Builder template!
  return <NetgainDocumentPdf payload={payload} />
}

// -----------------------------------------------------------------------------
// TEMPLATE 1: MODERN PROFESSIONAL (Stripe / Linear inspired)
// -----------------------------------------------------------------------------
const fallbackTheme = {
  primary: '#1E293B',
  secondary: '#64748B',
  accent: '#2563EB',
}

const modernStyles = (primary: string, secondary: string, accent: string) => StyleSheet.create({
  page: { backgroundColor: '#FFFFFF', paddingTop: 40, paddingLeft: 40, paddingRight: 40, paddingBottom: 100, fontFamily: 'NotoSans', color: '#1E293B' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 40 },
  logo: { height: 40, maxWidth: 120, objectFit: 'contain' },
  companyInfo: { alignItems: 'flex-end', fontSize: 9, color: secondary, lineHeight: 1.4 },
  companyName: { fontSize: 16, fontWeight: 'bold', color: primary, marginBottom: 4 },
  titleBlock: { backgroundColor: '#F8FAFC', padding: 20, borderRadius: 8, marginBottom: 30, borderLeftWidth: 4, borderLeftColor: accent },
  docTitle: { fontSize: 24, fontWeight: 'bold', color: primary, marginBottom: 4 },
  docMeta: { fontSize: 10, color: secondary },
  grid2: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 30 },
  infoCard: { width: '48%' },
  infoLabel: { fontSize: 8, textTransform: 'uppercase', color: secondary, marginBottom: 4, letterSpacing: 1 },
  infoText: { fontSize: 10, lineHeight: 1.4, color: primary },
  infoTextBold: { fontSize: 11, fontWeight: 'bold', color: primary },
  sectionTitle: { fontSize: 14, fontWeight: 'bold', color: primary, marginBottom: 12, borderBottomWidth: 1, borderBottomColor: '#E2E8F0', paddingBottom: 6 },
  table: { width: '100%', marginBottom: 30 },
  thRow: { flexDirection: 'row', backgroundColor: '#F1F5F9', paddingVertical: 8, paddingHorizontal: 10, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  th: { fontSize: 9, fontWeight: 'bold', color: secondary, textTransform: 'uppercase' },
  tr: { flexDirection: 'row', paddingVertical: 12, paddingHorizontal: 10, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  tdText: { fontSize: 9, color: '#334155' },
  tdTitle: { fontSize: 10, fontWeight: 'bold', color: primary, marginBottom: 4 },
  col1: { width: '50%' }, col2: { width: '15%', textAlign: 'center' }, col3: { width: '15%', textAlign: 'right' }, col4: { width: '20%', textAlign: 'right' },
  totalsBox: { width: '40%', alignSelf: 'flex-end', backgroundColor: '#F8FAFC', padding: 16, borderRadius: 6, marginBottom: 30 },
  totRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  totLabel: { fontSize: 9, color: secondary },
  totVal: { fontSize: 9, color: primary },
  grandRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#E2E8F0' },
  grandLabel: { fontSize: 11, fontWeight: 'bold', color: primary },
  grandVal: { fontSize: 11, fontWeight: 'bold', color: accent },
  notesBox: { marginBottom: 30, fontSize: 9, color: secondary, lineHeight: 1.5 },
  footer: { position: 'absolute', bottom: 30, left: 40, right: 40, flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: '#E2E8F0', paddingTop: 10 },
  footerText: { fontSize: 8, color: secondary },
  signatureBox: { width: 160, borderTopWidth: 1, borderTopColor: '#CBD5E1', paddingTop: 8 },
  signatureImg: { width: 120, height: 35, objectFit: 'contain' }
})

function ModernTemplate({ payload }: { payload: PdfPayload }) {
  const p = payload.companySettings?.primaryColor || fallbackTheme.primary
  const s = payload.companySettings?.secondaryColor || fallbackTheme.secondary
  const a = payload.companySettings?.accentColor || fallbackTheme.accent
  const st = modernStyles(p, s, a)

  const showCompanySig = (() => {
    const settings = payload.companySettings || {};
    if (payload.docType === 'Quotation' && settings.sigQuotation === false) return false;
    if (payload.docType === 'Invoice' && settings.sigInvoice === false) return false;
    if (payload.docType === 'SOW' && settings.sigSow === false) return false;
    if (payload.docType === 'Agreement' && settings.sigAgreement === false) return false;
    return true;
  })();

  return (
    <Document>
      <Page size="A4" style={st.page}>
        {/* Header */}
        <View style={st.header}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            {payload.companySettings?.logo && (
              <Image src={payload.companySettings.logo} style={st.logo} />
            )}
            <Text style={st.companyName}>{payload.companySettings?.name || 'Netgain Studio'}</Text>
          </View>
          <View style={st.companyInfo}>
            {(!payload.companySettings?.logo) && <Text style={{ marginBottom: 4 }}>{payload.docsSettings?.tagline}</Text>}
            <Text>{payload.companySettings?.email}</Text>
            <Text>{payload.companySettings?.phone}</Text>
            <Text>{payload.companySettings?.website}</Text>
            {payload.companySettings?.gst && <Text>GST: {payload.companySettings.gst}</Text>}
            {payload.companySettings?.panNumber && <Text>PAN: {payload.companySettings.panNumber}</Text>}
          </View>
        </View>

        {/* Title */}
        <View style={st.titleBlock}>
          <Text style={st.docTitle}>{payload.projectTitle || payload.docType}</Text>
          <Text style={st.docMeta}>Date: {getDocDate(payload.date)} - Document Reference: {payload.clientName.replace(/\s+/g, '-').toUpperCase()}-{new Date().getFullYear()}</Text>
        </View>

        {/* Info Grid */}
        <View style={st.grid2}>
          <View style={st.infoCard}>
            <Text style={st.infoLabel}>Prepared For</Text>
            <Text style={st.infoTextBold}>{payload.clientName}</Text>
            <Text style={st.infoText}>{payload.companyName}</Text>
            {payload.clientInfo?.mobile && <Text style={st.infoText}>{payload.clientInfo.mobile}</Text>}
            {payload.clientInfo?.gst && <Text style={st.infoText}>GST: {payload.clientInfo.gst}</Text>}
          </View>
          <View style={st.infoCard}>
            <Text style={st.infoLabel}>Prepared By</Text>
            <Text style={st.infoTextBold}>{payload.founderSettings?.name || 'Account Executive'}</Text>
            <Text style={st.infoText}>{payload.founderSettings?.designation || 'Netgain Studio'}</Text>
            <Text style={st.infoText}>{payload.founderSettings?.email || payload.companySettings?.email}</Text>
          </View>
        </View>

        {/* Content (SOW/Agreements text or Line Items) */}
        {payload.content && (
          <View style={{ marginBottom: 30 }}>
            <Text style={st.sectionTitle}>Agreement Details</Text>
            <MarkdownRenderer content={payload.content} style={{ fontSize: 10, lineHeight: 1.5, color: '#334155' }} />
          </View>
        )}

        {/* Line Items */}
        {payload.items && payload.items.length > 0 && (
          <View>
            <Text style={st.sectionTitle}>Investment Breakdown</Text>
            <View style={st.table}>
              <View style={st.thRow} wrap={false} minPresenceAhead={32}>
                <Text style={[st.th, st.col1]}>Service / Description</Text>
                <Text style={[st.th, st.col2]}>Price</Text>
                <Text style={[st.th, st.col3]}>Qty</Text>
                <Text style={[st.th, st.col4]}>Total</Text>
              </View>
              {payload.items.map((item, idx) => (
                <View key={idx} style={st.tr}>
                    <View style={st.col1}>
                      <Text style={st.tdTitle}>{item.serviceName}</Text>
                      {item.deliverables && item.deliverables.length > 0 && item.deliverables.map((d, i) => (
                        <Text key={i} style={st.tdText}>- {d}</Text>
                      ))}
                      
                    </View>
                  <Text style={[st.tdText, st.col2]}>{formatCurrency(item.finalPrice)}</Text>
                  <Text style={[st.tdText, st.col3]}>{item.quantity || 1}</Text>
                  <Text style={[st.tdText, st.col4]}>{formatCurrency((item.finalPrice) * (item.quantity || 1))}</Text>
                </View>
              ))}
            </View>

            {/* Totals */}
            <View style={st.totalsBox}>
              <View style={st.totRow}>
                <Text style={st.totLabel}>Subtotal</Text>
                <Text style={st.totVal}>{formatCurrency(payload.subtotal)}</Text>
              </View>
              {(payload.discountTotal || 0) > 0 && (
                <View style={st.totRow}>
                  <Text style={st.totLabel}>Discount</Text>
                  <Text style={[st.totVal, { color: '#EF4444' }]}>-{formatCurrency(payload.discountTotal)}</Text>
                </View>
              )}
              {resolveGstRate(payload.docsSettings?.gstRate, 0) > 0 && (
                <View style={st.totRow}>
                  <Text style={st.totLabel}>GST ({resolveGstRate(payload.docsSettings?.gstRate, 0)}%)</Text>
                  <Text style={st.totVal}>{formatCurrency(Math.max(0, (payload.grandTotal || 0) - (payload.subtotal || 0) + (payload.discountTotal || 0)))}</Text>
                </View>
              )}
              <View style={st.grandRow}>
                <Text style={st.grandLabel}>Grand Total</Text>
                <Text style={st.grandVal}>{formatCurrency(payload.grandTotal)}</Text>
              </View>
            </View>
          </View>
        )}

        {/* Payment & Bank Details */}
        <View style={st.grid2}>
          {payload.bankSettings?.accountNumber && (
            <View style={st.infoCard}>
              <Text style={st.sectionTitle}>Banking Details</Text>
              <Text style={st.infoTextBold}>{payload.bankSettings.bank}</Text>
              <Text style={st.infoText}>A/c Name: {payload.bankSettings.accountName}</Text>
              <Text style={st.infoText}>A/c No: {payload.bankSettings.accountNumber}</Text>
              <Text style={st.infoText}>IFSC: {payload.bankSettings.ifsc}</Text>
              {payload.bankSettings.upiId && <Text style={st.infoText}>UPI: {payload.bankSettings.upiId}</Text>}
            </View>
          )}
          {payload.paymentScheduleObj && (
            <View style={st.infoCard}>
              <Text style={st.sectionTitle}>Payment Schedule</Text>
              {payload.paymentScheduleObj.points.map((pt, i) => (
                <View key={i} wrap={false} style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                  <Text style={st.infoText}>{pt.label}</Text>
                  <Text style={st.infoTextBold}>{formatCurrency(((payload.fullProjectTotal || payload.grandTotal || 0) * pt.pct) / 100)}</Text>
                </View>
              ))}
            </View>
          )}
        </View>

        {/* Terms */}
        <View style={st.notesBox}>
          <Text style={st.sectionTitle} minPresenceAhead={24}>Terms & Conditions</Text>
          {payload.docsSettings?.customTerms ? (
             payload.docsSettings.customTerms.split('\n').map((t, i) => <Text key={i} style={{ marginBottom: 4 }}>- {t}</Text>)
          ) : (
             <Text>As per standard Netgain Studio terms of service.</Text>
          )}
        </View>

        {/* Signatures */}
        {(payload.signatureDetails || showCompanySig) && (
          <View style={{ marginTop: 40 }} wrap={false}>
            {payload.docType !== 'SOW' && payload.docType !== 'Agreement' && (
              <Text style={st.sectionTitle}>Execution</Text>
            )}
            <View style={{ flexDirection: 'row', gap: 60, marginTop: payload.docType === 'SOW' || payload.docType === 'Agreement' ? 30 : 15 }}>
              {showCompanySig && (
                <View style={st.signatureBox}>
                   <View style={{ height: 40, justifyContent: 'flex-end', marginBottom: 5 }}>
                     {payload.companySettings?.signature ? (
                       <Image src={payload.companySettings.signature} style={st.signatureImg} />
                     ) : (
                       <Text style={{ fontFamily: 'DancingScript', fontSize: 24, color: p }}>{payload.founderSettings?.name || payload.companySettings?.name}</Text>
                     )}
                   </View>
                   <Text style={st.infoTextBold}>{payload.founderSettings?.name || payload.companySettings?.name}</Text>
                   <Text style={st.infoLabel}>Authorized Representative</Text>
                </View>
              )}
              {payload.signatureDetails && (
                <View style={st.signatureBox}>
                   <View style={{ height: 40, justifyContent: 'flex-end', marginBottom: 5 }}>
                     {payload.signatureDetails.signatureImage ? (
                       <Image src={payload.signatureDetails.signatureImage} style={st.signatureImg} />
                     ) : (
                       <Text style={{ fontFamily: getSignatureFontFamily(payload.signatureDetails.signatureFont), fontSize: 24, color: p }}>{payload.signatureDetails.signatureText}</Text>
                     )}
                   </View>
                   <Text style={st.infoTextBold}>{payload.signatureDetails.clientName}</Text>
                   <Text style={st.infoText}>Verified: {payload.signatureDetails.signedAt}</Text>
                   <Text style={[st.infoText, { fontSize: 6 }]}>ID: {payload.signatureDetails.verificationId}</Text>
                </View>
              )}
            </View>
          </View>
        )}

        {/* Footer */}
        <View style={st.footer} fixed>
          <Text style={st.footerText}>{payload.companySettings?.name} - {payload.companySettings?.website}</Text>
          <Text style={st.footerText} render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>
        {payload.paidAt && <PaidStamp paidAt={payload.paidAt} />}
      </Page>
    </Document>
  )
}

// -----------------------------------------------------------------------------
// TEMPLATE 2: CORPORATE EXECUTIVE (Deloitte / EY style)
// -----------------------------------------------------------------------------
const corpStyles = (primary: string, secondary: string, accent: string) => StyleSheet.create({
  page: { backgroundColor: '#FFFFFF', paddingTop: 40, paddingLeft: 40, paddingRight: 40, paddingBottom: 100, fontFamily: 'NotoSans', color: '#333333' },
  headerStrip: { height: 12, backgroundColor: primary, position: 'absolute', top: 0, left: 0, right: 0 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 20, borderBottomWidth: 2, borderBottomColor: primary, paddingBottom: 20, marginBottom: 30 },
  logo: { height: 45, maxWidth: 120, objectFit: 'contain' },
  docType: { fontSize: 28, fontWeight: 'bold', color: primary, textTransform: 'uppercase', letterSpacing: 2 },
  grid: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 30 },
  box: { padding: 15, borderLeftWidth: 3, borderLeftColor: primary, backgroundColor: '#F9FAFB', width: '48%' },
  boxTitle: { fontSize: 9, fontWeight: 'bold', color: secondary, textTransform: 'uppercase', marginBottom: 6 },
  text: { fontSize: 10, lineHeight: 1.4 },
  textBold: { fontSize: 10, fontWeight: 'bold' },
  table: { width: '100%', marginBottom: 30, borderWidth: 1, borderColor: '#E5E7EB' },
  thRow: { flexDirection: 'row', backgroundColor: primary },
  th: { fontSize: 9, fontWeight: 'bold', color: '#FFFFFF', padding: 8 },
  tr: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: '#E5E7EB' },
  td: { padding: 8, fontSize: 9 },
  col1: { width: '55%' }, col2: { width: '15%', textAlign: 'center' }, col3: { width: '30%', textAlign: 'right' },
  totalsWrapper: { flexDirection: 'row', justifyContent: 'flex-end', marginBottom: 30 },
  totalsBox: { width: '50%', borderWidth: 1, borderColor: '#E5E7EB' },
  totRow: { flexDirection: 'row', justifyContent: 'space-between', padding: 8, borderTopWidth: 1, borderTopColor: '#E5E7EB' },
  totLabel: { fontSize: 10, fontWeight: 'bold' },
  totVal: { fontSize: 10 },
  footer: { position: 'absolute', bottom: 30, left: 40, right: 40, flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: secondary, paddingTop: 10 },
  footerText: { fontSize: 8, color: secondary },
  confidential: { position: 'absolute', bottom: 15, left: 40, right: 40, textAlign: 'center', fontSize: 8, color: '#9CA3AF', textTransform: 'uppercase', letterSpacing: 2 }
})

function CorporateTemplate({ payload }: { payload: PdfPayload }) {
  const p = payload.companySettings?.primaryColor || '#1E3A8A'
  const s = payload.companySettings?.secondaryColor || '#4B5563'
  const a = payload.companySettings?.accentColor || '#2563EB'
  const st = corpStyles(p, s, a)

  const showCompanySig = (() => {
    const settings = payload.companySettings || {};
    if (payload.docType === 'Quotation' && settings.sigQuotation === false) return false;
    if (payload.docType === 'Invoice' && settings.sigInvoice === false) return false;
    if (payload.docType === 'SOW' && settings.sigSow === false) return false;
    if (payload.docType === 'Agreement' && settings.sigAgreement === false) return false;
    return true;
  })();

  return (
    <Document>
      <Page size="A4" style={st.page}>
        <View style={st.headerStrip} fixed />
        
        <View style={st.header}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            {payload.companySettings?.logo && (
              <Image src={payload.companySettings.logo} style={st.logo} />
            )}
            <Text style={{ fontSize: 20, fontWeight: 'bold', color: p }}>{payload.companySettings?.name}</Text>
          </View>
          <Text style={st.docType}>{payload.docType}</Text>
        </View>

        <View style={st.grid}>
          <View style={st.box}>
            <Text style={st.boxTitle}>Client Information</Text>
            <Text style={st.textBold}>{payload.clientName}</Text>
            <Text style={st.text}>{payload.companyName}</Text>
            <Text style={st.text}>Date: {getDocDate(payload.date)}</Text>
          </View>
          <View style={st.box}>
            <Text style={st.boxTitle}>Corporate Details</Text>
            <Text style={st.textBold}>{payload.companySettings?.name}</Text>
            <Text style={st.text}>{payload.companySettings?.email}</Text>
            <Text style={st.text}>{payload.companySettings?.website}</Text>
            {payload.companySettings?.gst && <Text style={st.text}>GST: {payload.companySettings.gst}</Text>}
          </View>
        </View>

        {payload.content && (
          <View style={{ marginBottom: 30 }}>
            <Text style={[st.boxTitle, { color: p, borderBottomWidth: 1, borderBottomColor: '#E5E7EB', paddingBottom: 4, marginBottom: 8 }]}>Scope / Terms</Text>
            <MarkdownRenderer content={payload.content} style={{ fontSize: 10, lineHeight: 1.5 }} />
          </View>
        )}

        {payload.items && payload.items.length > 0 && (
          <View style={st.table}>
            <View style={st.thRow} wrap={false} minPresenceAhead={32}>
              <Text style={[st.th, st.col1]}>Description</Text>
              <Text style={[st.th, st.col2]}>Qty</Text>
              <Text style={[st.th, st.col3]}>Total Amount</Text>
            </View>
            {payload.items.map((item, idx) => (
              <View key={idx} style={st.tr}>
                  <View style={[st.td, st.col1]}>
                    <Text style={st.textBold}>{item.serviceName}</Text>
                    {item.deliverables && item.deliverables.length > 0 && item.deliverables.map((d, i) => <Text key={i} style={st.text}>- {d}</Text>)}
                    
                  </View>
                <Text style={[st.td, st.col2]}>{item.quantity || 1}</Text>
                <Text style={[st.td, st.col3]}>{formatCurrency((item.finalPrice) * (item.quantity || 1))}</Text>
              </View>
            ))}
          </View>
        )}

        <View style={st.totalsWrapper}>
          <View style={st.totalsBox}>
            <View style={[st.totRow, { borderTopWidth: 0 }]}><Text style={st.totLabel}>Subtotal</Text><Text style={st.totVal}>{formatCurrency(payload.subtotal)}</Text></View>
            {(payload.discountTotal || 0) > 0 && <View style={st.totRow}><Text style={st.totLabel}>Discount</Text><Text style={st.totVal}>-{formatCurrency(payload.discountTotal)}</Text></View>}
            {resolveGstRate(payload.docsSettings?.gstRate, 0) > 0 && <View style={st.totRow}><Text style={st.totLabel}>Taxes ({resolveGstRate(payload.docsSettings?.gstRate, 0)}%)</Text><Text style={st.totVal}>{formatCurrency(Math.max(0, (payload.grandTotal || 0) - (payload.subtotal || 0) + (payload.discountTotal || 0)))}</Text></View>}
            <View style={[st.totRow, { backgroundColor: '#F9FAFB' }]}><Text style={st.totLabel}>Grand Total</Text><Text style={[st.totVal, { fontWeight: 'bold' }]}>{formatCurrency(payload.grandTotal)}</Text></View>
          </View>
        </View>

        {(payload.signatureDetails || showCompanySig) && (
          <View style={{ paddingHorizontal: 40, marginTop: 30 }} wrap={false}>
            {payload.docType !== 'SOW' && payload.docType !== 'Agreement' && (
              <Text style={[st.boxTitle, { color: p }]}>Execution</Text>
            )}
            <View style={{ flexDirection: 'row', gap: 60, marginTop: payload.docType === 'SOW' || payload.docType === 'Agreement' ? 30 : 10 }}>
              {showCompanySig && (
                <View style={{ borderTopWidth: 1, borderTopColor: '#E5E7EB', paddingTop: 8, width: 160 }}>
                   <View style={{ height: 40, justifyContent: 'flex-end', marginBottom: 5 }}>
                     {payload.companySettings?.signature ? (
                       <Image src={payload.companySettings.signature} style={{ width: 120, height: 35, objectFit: 'contain' }} />
                     ) : (
                       <Text style={{ fontFamily: 'DancingScript', fontSize: 18, color: '#333333' }}>{payload.founderSettings?.name || payload.companySettings?.name}</Text>
                     )}
                   </View>
                   <Text style={st.textBold}>{payload.founderSettings?.name || payload.companySettings?.name}</Text>
                   <Text style={st.text}>Authorized Representative</Text>
                </View>
              )}
              {payload.signatureDetails && (
                <View style={{ borderTopWidth: 1, borderTopColor: '#E5E7EB', paddingTop: 8, width: 160 }}>
                   <View style={{ height: 40, justifyContent: 'flex-end', marginBottom: 5 }}>
                     {payload.signatureDetails.signatureImage ? (
                       <Image src={payload.signatureDetails.signatureImage} style={{ width: 120, height: 35, objectFit: 'contain' }} />
                     ) : (
                       <Text style={{ fontFamily: getSignatureFontFamily(payload.signatureDetails.signatureFont), fontSize: 18, color: '#333333' }}>{payload.signatureDetails.signatureText}</Text>
                     )}
                   </View>
                   <Text style={st.textBold}>{payload.signatureDetails.clientName}</Text>
                   <Text style={st.text}>Signed: {payload.signatureDetails.signedAt}</Text>
                   <Text style={[st.text, { fontSize: 6 }]}>ID: {payload.signatureDetails.verificationId}</Text>
                </View>
              )}
            </View>
          </View>
        )}

        <View style={st.footer} fixed>
          <Text style={st.footerText}>{payload.companySettings?.name} - Confidential</Text>
          <Text style={st.footerText} render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>
        <Text style={st.confidential} fixed>Strictly Confidential & Proprietary</Text>
        {payload.paidAt && <PaidStamp paidAt={payload.paidAt} />}
      </Page>
    </Document>
  )
}

// -----------------------------------------------------------------------------
// TEMPLATE 3: MINIMAL CLEAN (Apple / Notion style)
// -----------------------------------------------------------------------------
const minStyles = StyleSheet.create({
  page: { backgroundColor: '#FFFFFF', paddingTop: 50, paddingLeft: 50, paddingRight: 50, paddingBottom: 110, fontFamily: 'NotoSans', color: '#111827' },
  header: { marginBottom: 50 },
  logo: { width: 60, maxHeight: 30, objectFit: 'contain', marginBottom: 20 },
  docTitle: { fontSize: 24, fontWeight: 'bold', marginBottom: 10 },
  metaRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: '#F3F4F6', paddingBottom: 20, marginBottom: 30 },
  metaBlock: { marginRight: 60 },
  label: { fontSize: 8, color: '#6B7280', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 4 },
  value: { fontSize: 10, lineHeight: 1.5 },
  table: { width: '100%', marginBottom: 40 },
  tr: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: '#F3F4F6', paddingVertical: 12 },
  col1: { width: '70%' }, col2: { width: '30%', textAlign: 'right' },
  title: { fontSize: 10, fontWeight: 'bold' },
  desc: { fontSize: 9, color: '#6B7280', marginTop: 4 },
  totals: { alignSelf: 'flex-end', width: '40%', borderTopWidth: 2, borderTopColor: '#111827', paddingTop: 12 },
  totRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  footer: { position: 'absolute', bottom: 40, left: 50, right: 50, flexDirection: 'row', justifyContent: 'space-between' },
  footerText: { fontSize: 8, color: '#9CA3AF' }
})

function MinimalTemplate({ payload }: { payload: PdfPayload }) {
  const showCompanySig = (() => {
    const settings = payload.companySettings || {};
    if (payload.docType === 'Quotation' && settings.sigQuotation === false) return false;
    if (payload.docType === 'Invoice' && settings.sigInvoice === false) return false;
    if (payload.docType === 'SOW' && settings.sigSow === false) return false;
    if (payload.docType === 'Agreement' && settings.sigAgreement === false) return false;
    return true;
  })();

  return (
    <Document>
      <Page size="A4" style={minStyles.page}>
        <View style={minStyles.header}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 20 }}>
            {payload.companySettings?.logo && <Image src={payload.companySettings.logo} style={{ height: 30, maxWidth: 100, objectFit: 'contain' }} />}
            <Text style={{ fontSize: 16, fontWeight: 'bold', color: '#111827' }}>{payload.companySettings?.name}</Text>
          </View>
          <Text style={minStyles.docTitle}>{payload.docType}</Text>
        </View>

        <View style={minStyles.metaRow}>
          <View style={minStyles.metaBlock}>
            <Text style={minStyles.label}>To</Text>
            <Text style={minStyles.value}>{payload.clientName}</Text>
            <Text style={minStyles.value}>{payload.companyName}</Text>
          </View>
          <View style={minStyles.metaBlock}>
            <Text style={minStyles.label}>From</Text>
            <Text style={minStyles.value}>{payload.companySettings?.name}</Text>
            <Text style={minStyles.value}>{payload.companySettings?.email}</Text>
          </View>
          <View style={minStyles.metaBlock}>
            <Text style={minStyles.label}>Date</Text>
            <Text style={minStyles.value}>{getDocDate(payload.date)}</Text>
          </View>
        </View>

        {payload.content && (
          <View style={{ marginBottom: 40 }}>
            <MarkdownRenderer content={payload.content} style={{ fontSize: 10, lineHeight: 1.6 }} />
          </View>
        )}

        {payload.items && payload.items.length > 0 && (
          <View style={minStyles.table}>
            <View style={[minStyles.tr, { borderBottomWidth: 2, borderBottomColor: '#111827' }]}>
              <Text style={[minStyles.label, minStyles.col1]}>Description</Text>
              <Text style={[minStyles.label, minStyles.col2]}>Amount</Text>
            </View>
            {payload.items.map((item, idx) => (
              <View key={idx} style={minStyles.tr}>
                  <View style={minStyles.col1}>
                    <Text style={minStyles.title}>{item.serviceName}</Text>
                    {item.deliverables && item.deliverables.length > 0 && <Text style={minStyles.desc}>{item.deliverables.join(' - ')}</Text>}
                    
                  </View>
                <Text style={[minStyles.value, minStyles.col2]}>{formatCurrency((item.finalPrice) * (item.quantity || 1))}</Text>
              </View>
            ))}
          </View>
        )}

        <View style={minStyles.totals}>
           <View style={minStyles.totRow}><Text style={minStyles.label}>Subtotal</Text><Text style={minStyles.value}>{formatCurrency(payload.subtotal)}</Text></View>
           {resolveGstRate(payload.docsSettings?.gstRate, 0) > 0 && <View style={minStyles.totRow}><Text style={minStyles.label}>Tax ({resolveGstRate(payload.docsSettings?.gstRate, 0)}%)</Text><Text style={minStyles.value}>{formatCurrency(Math.max(0, (payload.grandTotal || 0) - (payload.subtotal || 0) + (payload.discountTotal || 0)))}</Text></View>}
           <View style={[minStyles.totRow, { marginTop: 10 }]}><Text style={[minStyles.label, { color: '#111827', fontWeight: 'bold' }]}>Total</Text><Text style={[minStyles.value, { fontWeight: 'bold', fontSize: 12 }]}>{formatCurrency(payload.grandTotal)}</Text></View>
        </View>

        {(payload.signatureDetails || showCompanySig) && (
          <View style={{ paddingHorizontal: 40, marginTop: 20 }} wrap={false}>
            {payload.docType !== 'SOW' && payload.docType !== 'Agreement' && (
              <Text style={[minStyles.label, { color: '#111827', borderBottomWidth: 1, borderBottomColor: '#F3F4F6', paddingBottom: 4, marginBottom: 10 }]}>Execution</Text>
            )}
            <View style={{ flexDirection: 'row', gap: 60, marginTop: payload.docType === 'SOW' || payload.docType === 'Agreement' ? 30 : 10 }}>
              {showCompanySig && (
                <View style={{ borderTopWidth: 1, borderTopColor: '#F3F4F6', paddingTop: 8, width: 160 }}>
                   <View style={{ height: 40, justifyContent: 'flex-end', marginBottom: 5 }}>
                     {payload.companySettings?.signature ? (
                       <Image src={payload.companySettings.signature} style={{ width: 120, height: 35, objectFit: 'contain' }} />
                     ) : (
                       <Text style={{ fontFamily: 'DancingScript', fontSize: 18, color: '#111827' }}>{payload.founderSettings?.name || payload.companySettings?.name}</Text>
                     )}
                   </View>
                   <Text style={minStyles.title}>{payload.founderSettings?.name || payload.companySettings?.name}</Text>
                   <Text style={minStyles.desc}>Authorized Representative</Text>
                </View>
              )}
              {payload.signatureDetails && (
                <View style={{ borderTopWidth: 1, borderTopColor: '#F3F4F6', paddingTop: 8, width: 160 }}>
                   <View style={{ height: 40, justifyContent: 'flex-end', marginBottom: 5 }}>
                     {payload.signatureDetails.signatureImage ? (
                       <Image src={payload.signatureDetails.signatureImage} style={{ width: 120, height: 35, objectFit: 'contain' }} />
                     ) : (
                       <Text style={{ fontFamily: getSignatureFontFamily(payload.signatureDetails.signatureFont), fontSize: 18, color: '#111827' }}>{payload.signatureDetails.signatureText}</Text>
                     )}
                   </View>
                   <Text style={minStyles.title}>{payload.signatureDetails.clientName}</Text>
                   <Text style={minStyles.desc}>Signed: {payload.signatureDetails.signedAt}</Text>
                   <Text style={[minStyles.desc, { fontSize: 6 }]}>ID: {payload.signatureDetails.verificationId}</Text>
                </View>
              )}
            </View>
          </View>
        )}

        <View style={minStyles.footer} fixed>
          <Text style={minStyles.footerText}>{payload.companySettings?.name}</Text>
          <Text style={minStyles.footerText} render={({ pageNumber }) => `${pageNumber}`} />
        </View>
        {payload.paidAt && <PaidStamp paidAt={payload.paidAt} />}
      </Page>
    </Document>
  )
}

// -----------------------------------------------------------------------------
// TEMPLATE 4: LUXURY ELEGANT (Premium Agency style)
// -----------------------------------------------------------------------------
const luxStyles = (gold: string, charcoal: string) => StyleSheet.create({
  page: { backgroundColor: '#FAFAFA', paddingTop: 50, paddingLeft: 50, paddingRight: 50, paddingBottom: 110, fontFamily: 'Times-Roman', color: charcoal },
  borderWrap: { position: 'absolute', top: 20, left: 20, right: 20, bottom: 20, borderWidth: 1, borderColor: gold },
  header: { alignItems: 'center', marginBottom: 40, borderBottomWidth: 1, borderBottomColor: gold, paddingBottom: 30 },
  logo: { width: 140, maxHeight: 60, objectFit: 'contain', marginBottom: 15 },
  docType: { fontSize: 20, color: gold, letterSpacing: 4, textTransform: 'uppercase' },
  grid: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 40, paddingHorizontal: 20 },
  titleText: { fontSize: 10, color: gold, fontStyle: 'italic', marginBottom: 5 },
  valText: { fontSize: 11, lineHeight: 1.6 },
  table: { paddingHorizontal: 20, marginBottom: 40 },
  tr: { flexDirection: 'row', borderBottomWidth: 0.5, borderBottomColor: '#D1D5DB', paddingVertical: 10 },
  col1: { width: '80%' }, col2: { width: '20%', textAlign: 'right' },
  service: { fontSize: 12, fontWeight: 'bold', marginBottom: 4 },
  desc: { fontSize: 10, color: '#6B7280', fontStyle: 'italic' },
  totals: { alignItems: 'flex-end', paddingHorizontal: 20 },
  totRow: { flexDirection: 'row', width: 200, justifyContent: 'space-between', marginBottom: 6 },
  totLabel: { fontSize: 10, color: '#6B7280' },
  totVal: { fontSize: 11 },
  footer: { position: 'absolute', bottom: 40, left: 0, right: 0, alignItems: 'center' },
  footerText: { fontSize: 9, color: '#9CA3AF', fontStyle: 'italic' }
})

function LuxuryTemplate({ payload }: { payload: PdfPayload }) {
  const gold = payload.companySettings?.primaryColor || '#D4AF37'
  const char = payload.companySettings?.secondaryColor || '#1F2937'
  const st = luxStyles(gold, char)

  const showCompanySig = (() => {
    const settings = payload.companySettings || {};
    if (payload.docType === 'Quotation' && settings.sigQuotation === false) return false;
    if (payload.docType === 'Invoice' && settings.sigInvoice === false) return false;
    if (payload.docType === 'SOW' && settings.sigSow === false) return false;
    if (payload.docType === 'Agreement' && settings.sigAgreement === false) return false;
    return true;
  })();

  return (
    <Document>
      <Page size="A4" style={st.page}>
        <View style={st.borderWrap} fixed />
        
        <View style={st.header}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 15 }}>
            {payload.companySettings?.logo && (
              <Image src={payload.companySettings.logo} style={{ height: 60, maxWidth: 140, objectFit: 'contain' }} />
            )}
            <Text style={{ fontSize: 24, color: char }}>{payload.companySettings?.name}</Text>
          </View>
          <Text style={st.docType}>{payload.docType}</Text>
        </View>

        <View style={st.grid}>
           <View>
             <Text style={st.titleText}>Prepared For</Text>
             <Text style={st.valText}>{payload.clientName}</Text>
             <Text style={st.valText}>{payload.companyName}</Text>
           </View>
           <View style={{ alignItems: 'flex-end' }}>
             <Text style={st.titleText}>Date</Text>
             <Text style={st.valText}>{getDocDate(payload.date)}</Text>
             <Text style={st.titleText}>Amount</Text>
             <Text style={st.valText}>{formatCurrency(payload.grandTotal)}</Text>
           </View>
        </View>

        {payload.content && (
          <View style={{ paddingHorizontal: 20, marginBottom: 40 }}>
            <MarkdownRenderer content={payload.content} style={{ fontSize: 11, lineHeight: 1.8, textAlign: payload.docType === 'SOW' ? 'left' : 'justify' }} />
          </View>
        )}

        {payload.items && payload.items.length > 0 && (
          <View style={st.table}>
            {payload.items.map((item, idx) => (
              <View key={idx} style={st.tr}>
                  <View style={st.col1}>
                    <Text style={st.service}>{item.serviceName}</Text>
                    {item.deliverables && item.deliverables.length > 0 && <Text style={st.desc}>{item.deliverables.join(', ')}</Text>}
                    
                  </View>
                <Text style={[st.valText, st.col2]}>{formatCurrency((item.finalPrice) * (item.quantity || 1))}</Text>
              </View>
            ))}
          </View>
        )}

        <View style={st.totals}>
          <View style={st.totRow}><Text style={st.totLabel}>Subtotal</Text><Text style={st.totVal}>{formatCurrency(payload.subtotal)}</Text></View>
          <View style={st.totRow}><Text style={st.totLabel}>Taxes</Text><Text style={st.totVal}>{formatCurrency((payload.grandTotal || 0) - (payload.subtotal || 0) + (payload.discountTotal || 0))}</Text></View>
          <View style={[st.totRow, { borderTopWidth: 1, borderTopColor: gold, paddingTop: 6, marginTop: 4 }]}><Text style={[st.totLabel, { color: gold }]}>Grand Total</Text><Text style={[st.totVal, { color: gold }]}>{formatCurrency(payload.grandTotal)}</Text></View>
        </View>

        {(payload.signatureDetails || showCompanySig) && (
          <View style={{ paddingHorizontal: 20, marginTop: 20 }} wrap={false}>
            {payload.docType !== 'SOW' && payload.docType !== 'Agreement' && (
              <Text style={[st.titleText, { color: gold, borderBottomWidth: 1, borderBottomColor: '#D1D5DB', paddingBottom: 4, marginBottom: 10 }]}>Execution</Text>
            )}
            <View style={{ flexDirection: 'row', gap: 60, marginTop: payload.docType === 'SOW' || payload.docType === 'Agreement' ? 30 : 10 }}>
              {showCompanySig && (
                <View style={{ borderTopWidth: 1, borderTopColor: gold, paddingTop: 8, width: 160 }}>
                   <View style={{ height: 40, justifyContent: 'flex-end', marginBottom: 5 }}>
                     {payload.companySettings?.signature ? (
                       <Image src={payload.companySettings.signature} style={{ width: 140, height: 35, objectFit: 'contain' }} />
                     ) : (
                       <Text style={{ fontFamily: 'DancingScript', fontSize: 20, color: char }}>{payload.founderSettings?.name || payload.companySettings?.name}</Text>
                     )}
                   </View>
                   <Text style={[st.service, { fontSize: 11 }]}>{payload.founderSettings?.name || payload.companySettings?.name}</Text>
                   <Text style={st.desc}>Authorized Representative</Text>
                </View>
              )}
              {payload.signatureDetails && (
                <View style={{ borderTopWidth: 1, borderTopColor: gold, paddingTop: 8, width: 160 }}>
                   <View style={{ height: 40, justifyContent: 'flex-end', marginBottom: 5 }}>
                     {payload.signatureDetails.signatureImage ? (
                       <Image src={payload.signatureDetails.signatureImage} style={{ width: 140, height: 35, objectFit: 'contain' }} />
                     ) : (
                       <Text style={{ fontFamily: getSignatureFontFamily(payload.signatureDetails.signatureFont), fontSize: 20, color: char }}>{payload.signatureDetails.signatureText}</Text>
                     )}
                   </View>
                   <Text style={[st.service, { fontSize: 11 }]}>{payload.signatureDetails.clientName}</Text>
                   <Text style={st.desc}>Signed: {payload.signatureDetails.signedAt}</Text>
                   <Text style={[st.desc, { fontSize: 6 }]}>ID: {payload.signatureDetails.verificationId}</Text>
                </View>
              )}
            </View>
          </View>
        )}

        <View style={st.footer} fixed>
          <Text style={st.footerText}>{payload.companySettings?.name} - {payload.companySettings?.website}</Text>
        </View>
        {payload.paidAt && <PaidStamp paidAt={payload.paidAt} />}
      </Page>
    </Document>
  )
}

