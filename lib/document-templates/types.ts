/**
 * Netgain Studio ERP — Document Template System
 * Type definitions and contracts.
 */

export type DocumentCategory = 'Quotation' | 'Invoice' | 'SOW' | 'Agreement'

export interface DocumentTemplate {
  id: string
  name: string
  category: DocumentCategory
  description?: string
  layout?: import('./defaults').Layout
  isSystem: boolean
  isActive: boolean
  isDefault: boolean
  htmlContent?: string
  accentColor?: string
  bgBannerColor?: string
  version: number
  createdBy?: string
  createdAt: string
  updatedAt: string
  archivedAt?: string | null
}

export interface DocumentRenderItem {
  name: string
  description?: string
  quantity: number
  unitPrice: number
  amount: number
}

export interface DocumentRenderData {
  category: DocumentCategory
  docNumber: string
  issueDate: string
  dueDate?: string
  effectiveDate?: string
  endDate?: string
  currency?: string // INR, USD, EUR, GBP
  projectTitle?: string
  
  // Business information
  business: {
    name: string
    mark?: string
    address?: string
    email?: string
    phone?: string
    website?: string
    gst?: string
    pan?: string
    logo?: string
  }

  // Client information
  client: {
    name: string
    company?: string
    address?: string
    email?: string
    phone?: string
    gst?: string
  }

  // Financial calculations
  items: DocumentRenderItem[]
  subtotal: number
  discountPercent?: number
  discountAmount?: number
  taxableAmount?: number
  gstPercent?: number
  gstAmount?: number
  totalAmount: number
  advancePercent?: number
  advanceAmount?: number
  amountInWords?: string

  // Payment & Bank details
  payment?: {
    terms?: string
    upiId?: string
    upiPayeeName?: string
    accountName?: string
    accountNumber?: string
    ifsc?: string
    bankName?: string
    qrCodeDataUrl?: string
    paidAt?: string | null
    isPaid?: boolean
  }

  // Scope, Timeline, Terms
  scope?: string | string[]
  timeline?: string
  responsibilities?: string
  terms?: string
  notes?: string
  signatory?: string

  // Client e-signature
  clientSignature?: {
    name: string
    signedAt: string
    signatureText?: string
    signatureImage?: string
    verificationId?: string
  }

  // Additional document-specific values exposed to uploaded HTML designs.
  fields?: Record<string, unknown>
}
