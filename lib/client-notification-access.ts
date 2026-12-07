import { supabaseAdmin } from './ads/server-guard'

// Compatibility for legacy notifications addressed by company/email. Ambiguous
// aliases fail closed; new notifications should always use the immutable CRM ID.
export async function clientNotificationKeys(clientId: string): Promise<string[]> {
  const { data, error } = await supabaseAdmin!.from('crm_clients').select('id,name,business,email')
  if (error) throw new Error('Client ownership unavailable')
  const owner = (data || []).find(row => row.id === clientId)
  if (!owner) return []
  const values = (row: any) => [row.id, row.name, row.business, row.email].filter(Boolean)
  return Array.from(new Set<string>(values(owner))).filter(value =>
    !(data || []).some(row => row.id !== clientId && values(row).some(candidate => String(candidate).trim().toLowerCase() === value.trim().toLowerCase()))
  )
}
