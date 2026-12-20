export type ClientAuditModule = 'Documents' | 'Projects' | 'Meetings' | 'Support' | 'Other'

/** Classify structured notification types first; older records only have a title. */
export function clientNotificationModule(notification: { type?: string; title?: string }): ClientAuditModule {
  const classify = (value: string): ClientAuditModule | undefined => {
    if (/\b(support|ticket)\b/.test(value)) return 'Support'
    if (/\b(document|invoice|payment|quotation|quote|agreement|sow|scope of work|billing)\b/.test(value)) return 'Documents'
    if (/\b(meeting|calendar|appointment)\b/.test(value)) return 'Meetings'
    if (/\b(project|task|milestone|requirement|approval|deliverable|workspace)\b/.test(value)) return 'Projects'
  }
  const normalize = (value = '') => (value || '').toLowerCase().replace(/[_-]/g, ' ')
  return classify(normalize(notification.type)) || classify(normalize(notification.title)) || 'Other'
}
