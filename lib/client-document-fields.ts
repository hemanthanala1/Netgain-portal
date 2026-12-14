const CLIENT_DOCUMENT_FIELDS = new Set(('id doc_id client_id client contact phone email client_address project_id project_title project type title status created created_at published published_version published_at visibility_status viewed_at downloaded_at signed_at signed_by is_locked version amount value total subtotal discount grand_total gst_rate tax due due_date valid_until duration services objectives deliverables milestones payment confidentiality revisions exclusions jurisdiction custom_terms quotation_ref sow_ref effective_date end_date template_id items payment_schedule_id payment_schedule_obj paid_at payment_date').split(' '))

export function clientDocumentFields(row: Record<string, any>) {
  return Object.fromEntries(Object.entries(row).filter(([key]) => CLIENT_DOCUMENT_FIELDS.has(key)))
}
