import { NextRequest, NextResponse } from 'next/server'
export const dynamic = 'force-dynamic'

import { getTemplateById } from '@/lib/document-templates/store'
import { renderDocumentHtml } from '@/lib/document-templates/renderer'
import type { DocumentCategory, DocumentRenderData } from '@/lib/document-templates/types'
import { resolveConfiguredGstRate } from '@/lib/gst-utils'
import path from 'path'
import fs from 'fs'

const SETTINGS_PATH = path.join(process.cwd(), '.nbos-settings.json')

function loadCompanySettings() {
  try {
    if (fs.existsSync(SETTINGS_PATH)) {
      return JSON.parse(fs.readFileSync(SETTINGS_PATH, 'utf-8'))
    }
  } catch (_) {}
  return {}
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const category: DocumentCategory = body.category || 'Quotation'
    const templateId: string = body.templateId || ''

    const template = getTemplateById(templateId, category)
    const settings = loadCompanySettings()

    const company = settings.company || {}
    const bank = settings.bank || {}
    const founder = settings.founder || {}
    const docs = settings.docs || {}

    // Build realistic sample data based on category and settings
    const sampleItems = [
      {
        name: 'UI/UX Design & Responsive Web Application',
        description: 'Complete user journey mapping, design systems in Figma, Next.js frontend, and mobile optimization.',
        quantity: 1,
        unitPrice: 28000,
        amount: 28000
      },
      {
        name: 'Cloud Infrastructure & API Integration',
        description: 'Supabase database design, authentication setup, and deployment orchestration.',
        quantity: 1,
        unitPrice: 12000,
        amount: 12000
      }
    ]

    const subtotal = 40000
    const discountAmount = 2000
    const taxableAmount = 38000
    const gstRate = resolveConfiguredGstRate(docs, 18)
    const gstAmount = Math.round(taxableAmount * gstRate / 100)
    const totalAmount = taxableAmount + gstAmount

    const todayStr = new Date().toISOString().split('T')[0]
    const due = new Date()
    due.setDate(due.getDate() + 15)
    const dueDateStr = due.toISOString().split('T')[0]

    const renderData: DocumentRenderData = {
      category,
      docNumber: `${category.substring(0, 3).toUpperCase()}-2026-001`,
      issueDate: todayStr,
      dueDate: dueDateStr,
      currency: 'INR',
      projectTitle: 'Website Design & Cloud Engineering',
      business: {
        name: company.name || 'Netgain Studio',
        mark: (company.name || 'N').charAt(0).toUpperCase(),
        address: company.address || 'Vijayawada, Andhra Pradesh, India',
        email: company.email || 'hello@netgainstudio.com',
        phone: company.phone || '+91 9347102347',
        website: company.website || 'netgain.studio',
        gst: company.gst,
        pan: company.pan
      },
      client: {
        name: 'Apex Enterprises Inc.',
        company: 'Apex Enterprises Inc.',
        address: 'Plot 42, Hitech City, Hyderabad, Telangana 500081',
        email: 'billing@apexenterprises.com',
        phone: '+91 9876543210',
        gst: '36AAACA1234A1Z5'
      },
      items: sampleItems,
      subtotal,
      discountPercent: 5,
      discountAmount,
      taxableAmount,
      gstPercent: gstRate,
      gstAmount,
      totalAmount,
      advancePercent: 30,
      advanceAmount: Math.round(totalAmount * 0.3),
      payment: {
        terms: docs.paymentTermsOneTime || '30% advance to begin. Remaining balance payable before final handover.',
        upiId: bank.upiId || 'netgain@hdfc',
        upiPayeeName: bank.accountName || company.name || 'Netgain Studio',
        accountName: bank.accountName || company.name || 'Netgain Studio',
        accountNumber: bank.accountNumber || '50200012345678',
        ifsc: bank.ifsc || 'HDFC0001234',
        bankName: bank.bank || 'HDFC Bank',
        paidAt: null,
        isPaid: false
      },
      scope: 'UI/UX design and responsive website development\nMobile, tablet and desktop optimisation\nContact form and basic on-page SEO\nTesting, deployment and handover',
      timeline: '2–3 weeks from receipt of advance and content',
      responsibilities: 'Provide approved content, brand assets, feedback and required account access on time.',
      terms: docs.customTerms || 'Quotation validity: 15 days from issue date.\nWork outside the agreed scope will be quoted separately.\nFinal source files / access are handed over after full payment.',
      notes: docs.invoiceNotes || 'Thank you for choosing Netgain Studio as your digital growth partner.',
      signatory: founder.name ? `${founder.name} (${founder.designation || 'Authorised Signatory'})` : 'For Netgain Studio',
      ...(body.sampleData || {})
    }

    // If template has custom HTML content, return it; otherwise render with our engine
    let html = ''
    if (template.htmlContent) {
      html = template.htmlContent
    } else {
      html = await renderDocumentHtml(renderData, template)
    }

    return NextResponse.json({
      success: true,
      html,
      template
    })
  } catch (err: any) {
    console.error('[Document Templates Preview API]', err)
    return NextResponse.json({ error: err.message || 'Failed to render preview' }, { status: 500 })
  }
}
