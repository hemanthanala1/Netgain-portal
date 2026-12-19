export type Attachment = { name: string; url: string }
export type SupportMessage = {
  id: string
  sender_role: string
  sender_name: string
  created_at: string
  message: string
  attachments?: Attachment[]
}
export type Ticket = {
  id: string
  client_id?: string
  title: string
  message: string
  created_at: string
  updated_at?: string
  project_id?: string
  status?: string
  priority?: string
  request_type?: string
  assigned_to?: string
  is_read?: boolean
  assigned_name?: string
  attachments?: Attachment[]
  reply?: string
  internal_notes?: string
  timeline?: { event: string; date: string; by: string; notes?: string }[]
}
export type Project = { id: string; title: string; client_id?: string }
export type Directory = {
  staff: { id: string; full_name: string; email: string }[]
  clients: { id: string; name: string; business: string; email: string }[]
  bookingUrl: string
}

export const topics: Record<string, string> = {
  general: 'General question', bug: 'Something is broken', design: 'Design change',
  dev_issue: 'Technical help', feature_req: 'New feature', change_req: 'Other change',
  billing: 'Billing', document: 'Documents', meeting: 'Meeting',
}
export const priorities: Record<string, string> = {
  low: 'Low', medium: 'Normal', high: 'High', urgent: 'Urgent', critical: 'Critical',
}
export const statuses: Record<string, string> = {
  open: 'Open', assigned: 'Assigned', in_progress: 'In progress', testing: 'Testing',
  waiting_for_client: 'Waiting for client', waiting_for_team: 'Waiting for team',
  resolved: 'Resolved', closed: 'Closed',
}

export function statusOf(ticket: Pick<Ticket, 'status'>) {
  return ticket.status?.trim().toLowerCase() || 'open'
}
export function finished(ticket: Pick<Ticket, 'status'>) {
  return ['resolved', 'closed'].includes(statusOf(ticket))
}
export function needsReply(ticket: Ticket, admin: boolean) {
  return admin ? ['open', 'waiting_for_team'].includes(statusOf(ticket)) : statusOf(ticket) === 'waiting_for_client'
}
export function statusLabel(ticket: Ticket, admin: boolean) {
  const status = statusOf(ticket)
  if (!admin && status === 'waiting_for_client') return 'Your reply needed'
  if (!admin && status === 'waiting_for_team') return 'Waiting for Netgain'
  return statuses[status] || status.replaceAll('_', ' ')
}
export function topicLabel(ticket: Ticket) {
  const topic = ticket.request_type || 'general'
  return topics[topic] || topic.replaceAll('_', ' ')
}

export function clientFor(ticket: Pick<Ticket, 'client_id'>, directory?: Directory) {
  const key = ticket.client_id?.trim().toLowerCase()
  if (!key) return
  if (key === 'admin') return
  const canonical = directory?.clients.find(client => client.id.toLowerCase() === key)
  if (canonical) return canonical
  const matches = directory?.clients.filter(client =>
    [client.business, client.name, client.email].some(value => value?.trim().toLowerCase() === key))
  if (matches?.length === 1) return matches[0]
}
export function supportKeysForClient(clientId: string, directory: Directory) {
  const client = directory.clients.find(entry => entry.id === clientId)
  if (!client) return [clientId]
  return [...new Set([clientId, ...[client.name, client.business, client.email]
    .map(value => value?.trim()).filter(value => value && clientFor({ client_id: value }, directory)?.id === clientId)])]
}
export function clientLabel(ticket: Ticket, directory?: Directory) {
  const client = clientFor(ticket, directory)
  return client?.business || client?.name || client?.email || ticket.client_id || 'Client'
}

export function sortedTickets(tickets: Ticket[]) {
  return [...tickets].sort((a, b) =>
    Date.parse(b.updated_at || b.created_at) - Date.parse(a.updated_at || a.created_at))
}

export function assignmentStatus(ticket: Ticket, assigned: boolean) {
  const status = statusOf(ticket)
  if (!['open', 'assigned'].includes(status)) return status
  return assigned ? 'assigned' : 'open'
}

export function validFileLink(url: string) {
  return typeof url === 'string' && (url.startsWith('/api/project-files/download?path=') || /^https:\/\//i.test(url))
}

export async function sendSupport(url: string, body: object | FormData, token?: string) {
  const headers = new Headers()
  if (token) headers.set('Authorization', 'Bearer ' + token)
  const form = body instanceof FormData
  if (!form) headers.set('Content-Type', 'application/json')
  const response = await fetch(url, { method: 'POST', headers, body: form ? body : JSON.stringify(body) })
  const result = await response.json().catch(() => null)
  if (response.status === 401) throw new Error('Please sign in again.')
  if (response.status === 413) throw new Error('The file is too large. Try a smaller file.')
  if (!response.ok || !result || result.error) throw new Error(result?.error || 'Could not save. Please try again.')
  return result
}
