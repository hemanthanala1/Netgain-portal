import { withNetgainProjectPlan } from './document-templates/defaults'
import { agreementNarrativeFields } from './document-templates/narrative-layout'
import { quotationFromHistory } from './quotation-invoice-source'
import { SupabaseClient } from '@supabase/supabase-js'
import { PdfPayload } from './pdf-template'
import { getOrSetServerCache } from './server-cache'
import { resolveConfiguredGstRate, resolveGstRate } from './gst-utils'
import { formatPaymentTimestamp } from './date-format'

const formatCurrency = (val: number) => {
  return 'INR ' + val.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function roundToTwo(num: number): number {
  return Math.round((num + Number.EPSILON) * 100) / 100
}

export async function buildPdfPayload(
  docType: string,
  doc: any,
  supabase: SupabaseClient
): Promise<PdfPayload> {
  // 1. Fetch Company settings, services (cached), signatures, and document line items
  let lineItems: any[] = []
  const [cResData, svResData, sigRes, itemsRes] = await Promise.all([
    getOrSetServerCache('portal:company_settings', 60, async () => {
      const { data, error } = await supabase.from('company_settings').select('*').order('updated_at', { ascending: false }).limit(1).maybeSingle()
      if (error) throw new Error('Could not load document settings')
      return data || null
    }),
    !doc.service_ids?.length ? [] : getOrSetServerCache('portal:services_active', 60, async () => {
      const { data } = await supabase.from('services').select('*').neq('status', 'archived')
      return data || []
    }),
    supabase.from('document_signatures')
      .select('*')
      .eq('document_type', docType)
      .eq('document_id', String(doc.id))
      .order('created_at', { ascending: false })
      .limit(1),
    supabase.from(
      docType === 'Quotation' ? 'quotation_items' :
      docType === 'Invoice' ? 'invoice_items' :
      docType === 'SOW' ? 'sow_items' :
      docType === 'Agreement' ? 'agreement_items' : 'quotation_items'
    ).select('*').eq(
      docType === 'Quotation' ? 'quotation_id' :
      docType === 'Invoice' ? 'invoice_id' :
      docType === 'SOW' ? 'sow_id' :
      docType === 'Agreement' ? 'agreement_id' : 'id'
    , doc.id).order('sort_order', { ascending: true })
  ])

  if (['Quotation','SOW','Agreement','Invoice'].includes(docType) && (itemsRes.error || sigRes.error)) {
    throw new Error('Could not load all document details')
  }
  const cRes = { data: cResData }
  const svRes = { data: svResData }

  const companyDocs = cRes.data?.docs || {}
  const paymentSchedules = withNetgainProjectPlan<any>(companyDocs.paymentSchedules)
  const services = svRes.data || []
  const signature = sigRes.data && sigRes.data.length > 0 ? sigRes.data[0] : null
  if (itemsRes && itemsRes.data) {
    lineItems = itemsRes.data
  }

  // 2. Build common settings
  const companySettings = cRes.data?.company || {}
  const founderSettings = cRes.data?.founder || {}
  const bankSettings = cRes.data?.bank || {}
  const docsSettings = {
    tagline: companyDocs.tagline || 'Your Growth Partner, Powered by AI',
    quotationValidity: String(doc.validity_days || companyDocs.quotationValidity || '14'),
    paymentTermsOneTime: doc.payment_terms_one_time || companyDocs.paymentTermsOneTime || '50% advance to begin, 50% balance on final delivery',
    paymentTermsMonthly: doc.payment_terms_monthly || companyDocs.paymentTermsMonthly || 'Full monthly fee payable in advance each cycle',
    gstRate: String(
      doc.gst_pct !== undefined && doc.gst_pct !== null && String(doc.gst_pct).trim() !== ''
        ? resolveGstRate(doc.gst_pct, 0)
        : resolveConfiguredGstRate(companyDocs, 0)
    ),
    extraTerms: doc.extra_terms || companyDocs.extraTerms || '',
    customTerms: doc.custom_terms || '',
    invoiceTerms: doc.invoice_terms || companyDocs.invoiceTerms || '',
    invoiceFooter: doc.invoice_footer || companyDocs.invoiceFooter || '',
    invoiceNotes: doc.invoice_notes || companyDocs.invoiceNotes || '',
    invoicePaymentInstructions: doc.invoice_payment_instructions || companyDocs.invoicePaymentInstructions || '',
    invoiceAdditionalText: doc.invoice_additional_text || companyDocs.invoiceAdditionalText || '',
  }

  // 3. Map signature if present only when a signature was collected
  let signatureDetails: PdfPayload['signatureDetails'] = undefined
  if (signature) {
    signatureDetails = {
      clientName: signature.client_name,
      company: signature.company,
      signatureType: signature.signature_type as any,
      signatureImage: signature.signature_image || undefined,
      signatureText: signature.signature_text || undefined,
      signatureFont: signature.signature_font || 'DancingScript',
      signedAt: new Date(signature.created_at).toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true
      }),
      verificationId: signature.verification_id
    }

  }

  // Base payload fields
  const basePayload: Partial<PdfPayload> = {
    docType: docType as any,
    docNumber: doc.doc_id || doc.invoice_number || doc.quotation_number || doc.sow_number || doc.agreement_number || doc.number || doc.id,
    date: doc.created || doc.date || doc.created_at,
    templateFields: {
      isPublished: doc.published === true,
      legacyContent: !['Quotation','Invoice','SOW','Agreement'].includes(docType),
      legacyIssued: Boolean((doc.published_at || doc.published || doc.signed_at || doc.paid_at) && !/^(ng4-|tpl_)/.test(doc.template_id || '')),
      notes: doc.notes || '',
    },
    adBudget: Number(doc.ad_budget) || 0,
    adBudgetBillThrough: !!doc.ad_budget_bill_through,
    validUntil: doc.valid_until || doc.valid || doc.due || (doc.validity_days ? `${doc.validity_days} Days` : undefined),
    status: doc.status,
    templateId: doc.template_id || 'modern',
    clientName: doc.contact || doc.client || 'Client',
    companyName: doc.client || undefined,
    projectTitle: doc.project_title || doc.project || doc.title || `${docType} — ${doc.client}`,
    clientInfo: {
      business: doc.business_type || doc.type || undefined,
      industry: doc.industry || undefined,
      mobile: doc.phone || undefined,
      gst: doc.gst || undefined,
      address: doc.address || doc.client_address || undefined,
      email: doc.email || doc.client_email || undefined,
    },
    companySettings,
    bankSettings,
    founderSettings,
    docsSettings,
    signatureDetails,
    paidAt: formatPaymentTimestamp(doc.paid_at || doc.payment_date)
  }

  // 4. Construct payload based on document type
  switch (docType) {
    case 'Quotation': {
      let sub = 0
      let dAmt = 0
      let tot = 0
      let itemsList: any[] = []
      let breakdownLines: string[] = []
      const qGstPct = resolveGstRate(docsSettings.gstRate, 0)

      if (lineItems.length > 0) {
        const computedSub = lineItems.reduce((a, item) => a + (Number(item.unit_price) * Number(item.quantity || 1)), 0)
        sub = doc.custom_subtotal !== null && doc.custom_subtotal !== undefined
          ? Number(doc.custom_subtotal)
          : computedSub
        const lineDisc = lineItems.reduce((a, item) => a + Number(item.discount || 0), 0)
        const overallDiscAmt = roundToTwo((sub - lineDisc) * (doc.discount_pct || 0) / 100)
        dAmt = lineDisc + overallDiscAmt
        const aft = Math.max(0, sub - dAmt)
        const gAmt = roundToTwo(aft * qGstPct / 100)
        tot = aft + gAmt

        itemsList = lineItems.map(item => {
          const qty = Number(item.quantity) || 1
          const unitVal = item.unit_price !== undefined && item.unit_price !== null
            ? Number(item.unit_price)
            : roundToTwo((Number(item.total) || 0) / qty)
          return {
            serviceName: item.service_name,
            finalPrice: unitVal,
            quantity: qty,
            category: 'Service',
            discount: Number(item.discount) || 0,
            pricing_model: services.find(s=>s.id===item.service_id)?.pricing || 'fixed',
            deliverables: item.description ? item.description.split('\n').map((d: string) => d.trim()).filter(Boolean) : []
          }
        })

        breakdownLines = lineItems.flatMap((item: any, i: number) => [
          `### ${i + 1}. ${item.service_name}`,
          `**Price:** ${formatCurrency(Number(item.unit_price))}${Number(item.discount || 0) > 0 ? `  |  **Discount:** ${formatCurrency(Number(item.discount || 0))}` : ''}  |  **Total:** ${formatCurrency(Number(item.total))}`,
          ''
        ])
      } else {
        const qServices = services.filter(s => (doc.service_ids || []).includes(s.id))
        const computedSub = qServices.reduce((a, s) => a + Number(s.quotation_price || s.price_max || s.base_price || 0), 0)
        sub = doc.custom_subtotal !== null && doc.custom_subtotal !== undefined
          ? Number(doc.custom_subtotal)
          : computedSub
        dAmt = roundToTwo(sub * (doc.discount_pct || 0) / 100)
        const aft = Math.max(0, sub - dAmt)
        const gAmt = roundToTwo(aft * qGstPct / 100)
        tot = aft + gAmt

        itemsList = qServices.map(s => ({
          serviceName: s.name,
          finalPrice: Number(s.quotation_price || s.price_max || s.base_price || 0),
          category: s.category || 'Service',
          timeline: s.timeline || 'TBD',
          pricing_model: s.pricing === 'monthly' ? 'Monthly Recurring' : 'One-Time Fixed',
          deliverables: s.deliverables || []
        }))

        breakdownLines = qServices.flatMap((s: any, i: number) => [
          `### ${i + 1}. ${s.name}`,
          `**Category:** ${s.category || 'Service'}  |  **Timeline:** ${s.timeline || 'TBD'}  |  **Model:** ${s.pricing === 'monthly' ? 'Monthly Recurring' : 'One-Time Fixed'}`,
          '',
          ...(s.deliverables?.map((d: any) => `- ${d}`) || []),
          '',
        ])
      }

      if (doc.ad_budget_bill_through && Number(doc.ad_budget)>0) {
        const spend = Number(doc.ad_budget)
        // Existing quotes may have shown an ad budget in their settings
        // without including it in the signed price. Respect that saved amount.
        const billed = roundToTwo((sub + spend - dAmt) * (1 + qGstPct / 100))
        if (doc.amount == null || Math.abs(Number(doc.amount)-billed)<0.02) {
          sub += spend
          tot = billed
          itemsList.push({serviceName:'Advertising budget',quantity:1,finalPrice:spend,pricing_model:'monthly'})
        } else basePayload.adBudgetBillThrough = false
      }
      const lines = [
        '## Why Netgain?',
        'We are a full-service digital growth agency specializing in high-converting digital experiences, data-driven marketing, and automation for modern businesses.',
        '',
        '## Service Breakdown',
        ...breakdownLines,
        '## Payment Terms',
        `- One-time services: ${doc.payment_terms_one_time || docsSettings.paymentTermsOneTime}`,
        `- Monthly retainers: ${doc.payment_terms_monthly || docsSettings.paymentTermsMonthly}`,
        '- Accepted: NEFT / IMPS / UPI / Cheque',
        '',
        doc.notes ? `## Additional Notes\n${doc.notes}` : '',
        '',
        '## Validity',
        `This quotation is valid for **${doc.validity_days || 14} days** from the date of issue.`,
      ]

      return {
        ...basePayload,
        docType: 'Quotation',
        content: lines.join('\n'),
        items: itemsList,
        subtotal: sub,
        discountTotal: dAmt,
        grandTotal: doc.amount == null ? tot : Number(doc.amount),
        fullProjectTotal: doc.amount == null ? tot : Number(doc.amount),
        fullSubtotal: sub,
        paymentScheduleObj: doc.payment_schedule_id ? paymentSchedules.find((p: any) => p.id === doc.payment_schedule_id) : null,
      } as PdfPayload
    }

    case 'Invoice': {
      let sub = 0
      let dAmt = 0
      let tot = 0
      let scaledItems: any[] = []
      let gstPct = Number(doc.gst_pct) || 0

      let pct = 100
      const paymentScheduleEntry = doc.payment_schedule_entry || ''
      if (paymentScheduleEntry) {
        const match = paymentScheduleEntry.match(/\((\d+(?:\.\d+)?)%\)/)
        if (match) {
          pct = Number(match[1])
        }
      }
      const scaleFactor = pct / 100

      if (lineItems.length > 0) {
        sub = lineItems.reduce((a, item) => a + (Number(item.unit_price) * Number(item.quantity || 1)), 0)
        const lineDisc = lineItems.reduce((a, item) => a + Number(item.discount || 0), 0)
        const discType = doc.discount_type || 'percentage'
        const discVal = Number(doc.discount_value) || 0
        const overallDiscAmt = discType === 'percentage'
          ? roundToTwo((sub - lineDisc) * discVal / 100)
          : discVal
        dAmt = lineDisc + overallDiscAmt
        const aft = Math.max(0, sub - dAmt)
        const gAmt = roundToTwo(aft * gstPct / 100)
        tot = aft + gAmt

        scaledItems = lineItems.map(item => {
          const qty = Number(item.quantity) || 1
          const unitBase = item.unit_price !== undefined && item.unit_price !== null
            ? Number(item.unit_price)
            : roundToTwo((Number(item.total) || 0) / qty)
          const scaledUnit = roundToTwo(unitBase * scaleFactor)
          return {
            serviceName: paymentScheduleEntry ? `${item.service_name} - ${paymentScheduleEntry}` : item.service_name,
            finalPrice: scaledUnit,
            discount: roundToTwo(Number(item.discount || 0) * scaleFactor),
            quantity: qty,
            category: 'Service',
            pricing_model: 'fixed',
            deliverables: item.description ? item.description.split('\n').map((d: string) => d.trim()).filter(Boolean) : []
          }
        })
      } else {
        const qServices = services.filter(s => (doc.service_ids || []).includes(s.id))
        sub = qServices.reduce((a, s) => a + Number(s.quotation_price || s.price_max || s.base_price || 0), 0)
        const discVal = Number(doc.discount_value) || 0
        const discType = doc.discount_type || 'percentage'
        const overallDiscAmt = discType === 'percentage' ? roundToTwo(sub * discVal / 100) : discVal
        dAmt = overallDiscAmt
        const aft = Math.max(0, sub - dAmt)
        const gAmt = roundToTwo(aft * gstPct / 100)
        tot = aft + gAmt

        scaledItems = qServices.map(s => {
          const scaledPrice = roundToTwo(Number(s.quotation_price || s.price_max || s.base_price || 0) * scaleFactor)
          return {
            serviceName: paymentScheduleEntry ? `${s.name} - ${paymentScheduleEntry}` : s.name,
            finalPrice: scaledPrice,
            category: s.category || 'Service',
            pricing_model: s.pricing || 'fixed',
            deliverables: s.deliverables || []
          }
        })
      }

      if (doc.custom_subtotal != null) sub = Number(doc.custom_subtotal)
      if (doc.ad_budget_bill_through && Number(doc.ad_budget)>0) {
        sub += Number(doc.ad_budget)
        scaledItems.push({serviceName:'Advertising budget',finalPrice:roundToTwo(Number(doc.ad_budget)*scaleFactor),quantity:1})
      }
      const scaledSub = roundToTwo(sub * scaleFactor)
      const scaledDAmt = roundToTwo(dAmt * scaleFactor)
      const scaledAft = Math.max(0, scaledSub - scaledDAmt)
      const scaledGAmt = roundToTwo(scaledAft * gstPct / 100)
      const scaledTot = scaledAft + scaledGAmt

      const today = new Date(doc.created || Date.now()).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
      const dueFormatted = doc.due
        ? new Date(doc.due).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
        : new Date(Date.now() + 10 * 864e5).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })

      const content = [
        `## Invoice Details`,
        `**Invoice Date:** ${today}  |  **Due Date:** ${dueFormatted}`,
        `**Invoice Ref:** ${doc.doc_id}`,
        `${doc.gst ? `**Client GST:** ${doc.gst}` : ''}`,
        '',
        '## Services',
        ...scaledItems.flatMap((s: any, i: number) => [
          `### ${i + 1}. ${s.serviceName}`,
          `Category: ${s.category}  |  ${s.pricing_model === 'monthly' ? 'Monthly Recurring' : 'One-Time'}`,
          ...(s.deliverables?.map((d: any) => `- ${d}`) || []),
          '',
        ]),
        '## Payment Details',
        '__BANK_DETAILS__',
        ...(doc.invoice_payment_instructions ? ['', doc.invoice_payment_instructions] : (companyDocs.invoicePaymentInstructions ? ['', companyDocs.invoicePaymentInstructions] : [])),
        ...(doc.invoice_additional_text ? ['', '## Additional Details', doc.invoice_additional_text] : (companyDocs.invoiceAdditionalText ? ['', '## Additional Details', companyDocs.invoiceAdditionalText] : [])),
        ...(doc.notes ? ['', '## Notes', doc.notes] : []),
      ].join('\n')

      return {
        ...basePayload,
        docType: 'Invoice',
        templateFields: { ...basePayload.templateFields, paymentScheduleEntry, sourceQuotationRef: quotationFromHistory(doc.history)?.ref || '', notes: doc.notes || '' },
        content,
        items: scaledItems,
        subtotal: scaledSub,
        discountTotal: scaledDAmt,
        grandTotal: doc.amount == null ? scaledTot : Number(doc.amount),
        fullProjectTotal: tot,
        fullSubtotal: sub,
        paymentScheduleObj: doc.payment_schedule_id ? paymentSchedules.find((p: any) => p.id === doc.payment_schedule_id) : null,
      } as PdfPayload
    }

    case 'SOW': {
      let sowDeliverables = ''
      let sub = Number(doc.value) || 0
      let dAmt = 0
      let tot = Number(doc.value) || 0
      let itemsList: any[] = []

      if (lineItems.length > 0) {
        sub = lineItems.reduce((a, item) => a + (Number(item.unit_price) * Number(item.quantity)), 0)
        const lineDisc = lineItems.reduce((a, item) => a + Number(item.discount || 0), 0)
        const overallDiscAmt = Number(doc.discount_value) || 0
        dAmt = lineDisc + overallDiscAmt
        const lineTax = lineItems.reduce((a, item) => a + roundToTwo(((Number(item.unit_price) * Number(item.quantity)) - Number(item.discount || 0)) * (Number(item.tax) / 100)), 0)
        tot = (sub - dAmt) + lineTax

        sowDeliverables = lineItems.map((item: any) => `**${item.service_name}**\n${item.description || ''}`).join('\n\n')
        itemsList = lineItems.map(item => {
          const qty = Number(item.quantity) || 1
          const unitVal = item.unit_price !== undefined && item.unit_price !== null
            ? Number(item.unit_price)
            : roundToTwo((Number(item.total) || 0) / qty)
          return {
            serviceName: item.service_name,
            finalPrice: unitVal,
            quantity: qty,
            category: 'Service',
            pricing_model: 'fixed',
            deliverables: item.description ? item.description.split('\n').filter(Boolean) : []
          }
        })
      } else {
        sowDeliverables = (doc.deliverables || '').split('\n').filter(Boolean).map((d: string) => `- ${d}`).join('\n')
        itemsList = []
      }

      const content = [
        '## Project Overview',
        `**Project:** ${doc.project}`,
        `**Client:** ${doc.client}`,
        `**Timeline:** ${doc.timeline || 'To be defined in kickoff'}`,
        `**Contract Value:** ${tot ? formatCurrency(tot) : 'As per quotation'}`,
        '',
        '## Objectives',
        doc.objectives || "To deliver a high-quality solution that meets the client's business goals.",
        '',
        '## Deliverables',
        sowDeliverables,
        '',
        doc.milestones ? `## Project Milestones\n${doc.milestones.split('\n').filter(Boolean).map((m: string, i: number) => `**Milestone ${i + 1}:** ${m}`).join('\n')}` : '',
        '',
        '## Payment Terms',
        doc.payment,
        '',
        '## Revision Policy',
        doc.revisions,
        '',
        '## Exclusions',
        ...(doc.exclusions || '').split(',').map((e: string) => `- ${e.trim()}`),
        '',
        '## Jurisdiction',
        `This agreement shall be governed by the laws of **${doc.jurisdiction || 'Hyderabad, Telangana, India'}**.`,
      ].filter(l => l !== null).join('\n')

      return {
        ...basePayload,
        docType: 'SOW',
        templateFields: {
          ...basePayload.templateFields, quotationRef:doc.quotation_ref||'', timeline:doc.timeline||'',
          startDate:doc.start_date||'',endDate:doc.end_date||'',objectives:doc.objectives||'',deliverables:doc.deliverables||'',
          milestones:doc.milestones||'',payment:doc.payment||'',revisions:doc.revisions||'',exclusions:doc.exclusions||'',
          confidentiality:doc.confidentiality||'',jurisdiction:doc.jurisdiction||'',
        },
        content,
        items: itemsList,
        subtotal: sub,
        discountTotal: dAmt,
        grandTotal: doc.value == null ? tot : Number(doc.value),
      } as PdfPayload
    }

    case 'Agreement': {
      let sub = Number(doc.value) || 0
      let dAmt = 0
      let tot = Number(doc.value) || 0
      let itemsList: any[] = []
      let servicesCovered = ''

      if (lineItems.length > 0) {
        sub = lineItems.reduce((a, item) => a + (Number(item.unit_price) * Number(item.quantity)), 0)
        const lineDisc = lineItems.reduce((a, item) => a + Number(item.discount || 0), 0)
        const overallDiscAmt = Number(doc.discount_value) || 0
        dAmt = lineDisc + overallDiscAmt
        const lineTax = lineItems.reduce((a, item) => a + roundToTwo(((Number(item.unit_price) * Number(item.quantity)) - Number(item.discount || 0)) * (Number(item.tax) / 100)), 0)
        tot = (sub - dAmt) + lineTax

        servicesCovered = lineItems.map((item: any) => `- ${item.service_name}: ${item.description || ''}`).join('\n')
        itemsList = lineItems.map(item => {
          const qty = Number(item.quantity) || 1
          const unitVal = item.unit_price !== undefined && item.unit_price !== null
            ? Number(item.unit_price)
            : roundToTwo((Number(item.total) || 0) / qty)
          return {
            serviceName: item.service_name,
            finalPrice: unitVal,
            quantity: qty,
            category: 'Service',
            pricing_model: 'fixed',
            deliverables: item.description ? item.description.split('\n').filter(Boolean) : []
          }
        })
      } else {
        servicesCovered = (doc.services || '').split('\n').filter(Boolean).map((s: string) => `- ${s.trim()}`).join('\n')
        itemsList = []
      }

      const content = [
        `## Agreement Details`,
        `**Agreement Type:** ${doc.type}`,
        `**Client:** ${doc.client}`,
        `**Duration:** ${doc.duration || 'As agreed'}`,
        `**Contract Value:** ${tot > 0 ? formatCurrency(tot) : 'As per schedule'}`,
        '',
        '## Scope of Services',
        servicesCovered,
        '',
        '## Intellectual Property',
        doc.ip,
        '',
        '## Payment Schedule',
        '__PAYMENT_SCHEDULE__',
        '',
        '## Confidentiality',
        'Both parties agree to maintain strict confidentiality of all proprietary information, business processes, and client data shared during this engagement.',
        '',
        '## Cancellation Policy',
        doc.cancellation,
        '',
        '## Governing Law',
        `This agreement is governed by the laws of **${doc.jurisdiction || 'Hyderabad, Telangana, India'}**. Any disputes shall be resolved through arbitration in ${doc.jurisdiction || 'Hyderabad'}.`,
      ].join('\n')

      return {
        ...basePayload,
        docType: 'Agreement',
        templateFields: { ...basePayload.templateFields, ...agreementNarrativeFields({
          type:doc.type,services:doc.services,quotationRef:doc.quotation_ref,sowRef:doc.sow_ref,duration:doc.duration,
          effectiveDate:doc.effective_date,endDate:doc.end_date,paymentTerms:doc.payment_terms,
          confidentiality:doc.confidentiality,liability:doc.liability,revisions:doc.revisions,disputeResolution:doc.dispute_resolution,
          jurisdiction:doc.jurisdiction,ip:doc.ip,cancellation:doc.cancellation,status:doc.status,published:doc.published,
        }) },
        content,
        items: itemsList,
        subtotal: sub,
        discountTotal: dAmt,
        grandTotal: doc.value == null ? tot : Number(doc.value),
      } as PdfPayload
    }

    case 'Proposal': {
      const content = [
        '# Business Proposal',
        `**Client:** ${doc.client}`,
        `**Project Title:** ${doc.project_title}`,
        `**Est. Value:** ${doc.value ? formatCurrency(Number(doc.value)) : 'TBD'}`,
        `**Timeline:** ${doc.timeline || 'TBD'}`,
        '',
        '## Scope of Work & Deliverables',
        doc.scope || 'To be discussed.',
        '',
        '## Investment & Pricing',
        doc.pricing_details || 'Pricing details to be agreed.',
        '',
        '## Terms & Conditions',
        doc.terms || 'Standard business engagement terms.',
        '',
        '---',
        '| Netgain Studio | Client |',
        '|---|---|',
        '| Signature: _________________ | Signature: _________________ |',
        '| Date: _________________ | Date: _________________ |',
      ].join('\n')

      return {
        ...basePayload,
        docType: 'SOW', // Use SOW stylesheet mapping
        projectTitle: doc.project_title,
        content,
        items: [],
        subtotal: Number(doc.value) || 0,
        discountTotal: 0,
        grandTotal: Number(doc.value) || 0,
      } as PdfPayload
    }

    case 'Contract': {
      const content = [
        '# Standard Service Contract',
        `**Client:** ${doc.client}`,
        `**Contract Type:** ${doc.type || 'Service Contract'}`,
        `**Contract Value:** ${doc.value ? formatCurrency(Number(doc.value)) : 'As per schedule'}`,
        `**Duration:** ${doc.duration || 'TBD'}`,
        '',
        '## Deliverables',
        doc.deliverables || 'As detailed in the Scope of Work.',
        '',
        '## Payment Terms',
        doc.payment_terms || 'Standard Netgain terms apply.',
        '',
        '## Termination Clause',
        doc.termination_clause || 'Either party may terminate with 30 days written notice.',
        '',
        '## Governing Law',
        `This contract is governed by the laws of ${doc.governing_law || 'Hyderabad, Telangana, India'}.`,
        '',
        '---',
        '| Netgain Studio | Client |',
        '|---|---|',
        '| Signature: _________________ | Signature: _________________ |',
        '| Date: _________________ | Date: _________________ |',
      ].join('\n')

      return {
        ...basePayload,
        docType: 'Agreement', // Use Agreement stylesheet mapping
        projectTitle: `${doc.type || 'Contract'} — ${doc.client}`,
        content,
        items: [],
        subtotal: Number(doc.value) || 0,
        discountTotal: 0,
        grandTotal: Number(doc.value) || 0,
      } as PdfPayload
    }

    case 'PRD': {
      const content = `# Product Requirements Document (PRD)\n\n## Executive Summary\n**Product:** ${doc.title}\n**Client:** ${doc.client}\n**Tech Stack:** ${doc.stack || 'Not specified'}\n\n## Problem Statement & Objectives\nDetailed product requirements are stored in the development blueprints.\n\n## Core Features\nStandard product modules and capabilities.`
      return {
        ...basePayload,
        docType: 'PRD',
        content,
        items: [],
        subtotal: 0,
        discountTotal: 0,
        grandTotal: 0
      } as PdfPayload
    }

    case 'Marketing':
    case 'MarketingReport': {
      const content = `# Marketing Performance Report\n\n**Client:** ${doc.client}\n**Report Title:** ${doc.title}`
      return {
        ...basePayload,
        docType: 'MarketingReport',
        content,
        items: [],
        subtotal: 0,
        discountTotal: 0,
        grandTotal: 0
      } as PdfPayload
    }

    default: {
      return {
        ...basePayload,
        docType: 'Agreement',
        content: doc.content || 'Document content not specified.',
        items: [],
        subtotal: 0,
        discountTotal: 0,
        grandTotal: 0
      } as PdfPayload
    }
  }
}
