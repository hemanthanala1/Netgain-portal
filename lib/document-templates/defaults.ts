import type { DocumentTemplate } from './types'

export const SYSTEM_TEMPLATES: DocumentTemplate[] = [
  {
    id: 'quotation-classic-blue',
    name: 'Quotation — Classic Blue',
    category: 'Quotation',
    description: 'Executive two-column header with Netgain brand blue accents, structured line items table, and payment schedule.',
    isSystem: true,
    isActive: true,
    isDefault: true,
    accentColor: '#2478ed',
    bgBannerColor: '#eaf3ff',
    version: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  },
  {
    id: 'quotation-minimal',
    name: 'Quotation — Minimal',
    category: 'Quotation',
    description: 'Clean monochrome layout with high-contrast typography and distraction-free deliverables breakdown.',
    isSystem: true,
    isActive: true,
    isDefault: false,
    accentColor: '#1e293b',
    bgBannerColor: '#f8fafc',
    version: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  },
  {
    id: 'invoice-upi-payment',
    name: 'Invoice — UPI Payment',
    category: 'Invoice',
    description: 'Official tax invoice featuring scannable UPI QR code payment, verified payee details, totals banner, and amount in words.',
    isSystem: true,
    isActive: true,
    isDefault: true,
    accentColor: '#15945b',
    bgBannerColor: '#eaf8f0',
    version: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  },
  {
    id: 'invoice-classic-blue',
    name: 'Invoice — Classic Blue',
    category: 'Invoice',
    description: 'Corporate blue billing statement with bank wire transfer details and structured invoice itemization.',
    isSystem: true,
    isActive: true,
    isDefault: false,
    accentColor: '#2478ed',
    bgBannerColor: '#eaf3ff',
    version: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  },
  {
    id: 'sow-professional',
    name: 'SOW — Professional',
    category: 'SOW',
    description: 'Comprehensive Scope of Work detailing project overview, itemized deliverables, timeline, and client responsibilities.',
    isSystem: true,
    isActive: true,
    isDefault: true,
    accentColor: '#2478ed',
    bgBannerColor: '#eaf3ff',
    version: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  },
  {
    id: 'agreement-standard',
    name: 'Agreement — Standard',
    category: 'Agreement',
    description: 'Formal Master Services Agreement with numbered legal clauses, deliverables scope, payment terms, and mutual execution signature blocks.',
    isSystem: true,
    isActive: true,
    isDefault: true,
    accentColor: '#15945b',
    bgBannerColor: '#eaf8f0',
    version: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  }
]
