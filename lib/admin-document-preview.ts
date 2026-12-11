export const ADMIN_DOCUMENT_PREVIEW_PARAM = 'previewDocument'

const routes = {
  Quotation: '/documents/quotations',
  Invoice: '/documents/invoices',
  SOW: '/documents/sow',
  Agreement: '/documents/agreements',
  PRD: '/prd',
  Marketing: '/marketing',
} as const

export type AdminDocumentType = keyof typeof routes

export function adminDocumentPreviewHref(type: AdminDocumentType, id: string) {
  const params = new URLSearchParams({ [ADMIN_DOCUMENT_PREVIEW_PARAM]: id })
  return `${routes[type]}?${params.toString()}`
}

export function findAdminPreviewDocument<T extends { id: string }>(items: readonly T[], id: string) {
  // Row IDs are scoped to this page's document type, not the visible label.
  return items.find(item => item.id === id)
}
