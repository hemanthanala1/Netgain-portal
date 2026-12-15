import { hasPermission } from './permissions'

export interface SearchItem {
  id: string
  title: string
  subtitle: string
  link: string
}

type Row = Record<string, unknown>
export const SEARCH_LIMIT = 80
const value = (row: Row, key: string, fallback = '') => String(row[key] ?? fallback)
const pathId = (row: Row) => encodeURIComponent(value(row, 'id'))

const documentSource = (table: string, category: string, path: string) => ({
  table, category, module: 'documents', fields: ['doc_id', 'client'],
  format: (r: Row) => ({ title: value(r, 'doc_id', 'Untitled document'), subtitle: 'Client: ' + value(r, 'client'), link: path }),
})

export const searchSources = [
  { table: 'crm_clients', category: 'Clients', module: 'crm', fields: ['name', 'business'], format: (r: Row) => ({ title: value(r, 'name'), subtitle: value(r, 'business', 'CRM Client'), link: '/crm/' + pathId(r) }) },
  { table: 'projects', category: 'Projects', module: 'projects', fields: ['title', 'client', 'doc_id'], format: (r: Row) => ({ title: value(r, 'title'), subtitle: value(r, 'client'), link: '/projects?projectId=' + pathId(r) }) },
  documentSource('quotations', 'Quotations', '/documents/quotations'),
  documentSource('invoices', 'Invoices', '/documents/invoices'),
  documentSource('agreements', 'Agreements', '/documents/agreements'),
  documentSource('sows', 'SOWs', '/documents/sow'),
  { table: 'meetings', category: 'Meetings', module: 'meetings', fields: ['event_type', 'client'], extraFields: ['meeting_date'], format: (r: Row) => ({ title: value(r, 'event_type', 'Consultation Meeting'), subtitle: value(r, 'meeting_date'), link: '/meetings/' + pathId(r) }) },
  { table: 'client_notifications', category: 'Support Tickets', module: 'support', fields: ['title', 'message'], supportOnly: true, format: (r: Row) => ({ title: value(r, 'title'), subtitle: value(r, 'message').slice(0, 60), link: '/support?ticket=' + pathId(r) }) },
  { table: 'services', category: 'Services', module: 'services', fields: ['name'], format: (r: Row) => ({ title: value(r, 'name'), subtitle: 'Services Catalog', link: '/services' }) },
  { table: 'team_members', category: 'Team Members', module: 'team', fields: ['name', 'role', 'email'], format: (r: Row) => ({ title: value(r, 'name'), subtitle: value(r, 'role', 'Member'), link: '/team' }) },
  { table: 'profiles', category: 'Staff Profiles', module: 'team', fields: ['full_name', 'email'], format: (r: Row) => ({ title: value(r, 'full_name', 'Staff profile'), subtitle: value(r, 'email'), link: '/team' }) },
  { table: 'project_files', category: 'Files', module: 'projects', fields: ['name', 'category'], extraFields: ['project_id'], format: (r: Row) => ({ title: value(r, 'name'), subtitle: value(r, 'category'), link: r.project_id ? '/projects?projectId=' + encodeURIComponent(value(r, 'project_id')) : '/projects' }) },
]

export function sourcesForPermissions(permissions: string[]) {
  return searchSources.filter(s => hasPermission(permissions, s.module, 'read'))
}

export function searchPattern(query: string) {
  return '%' + query.replace(/[\\%_*]/g, '\\$&') + '%'
}

export function highlightParts(text: string, query: string) {
  const term = query.trim()
  if (!term) return [text]
  return text.split(new RegExp('(' + term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi'))
}
