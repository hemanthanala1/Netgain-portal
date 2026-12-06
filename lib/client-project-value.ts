export interface ClientValueDocument {
  id: string
  type: string
  amount: number
  status: string
  date?: string
  published_at?: string
  raw?: any
}

export interface ClientValueProject {
  id: string
  title: string
  client: string
  budget?: number
}

interface ProjectDocumentGroup {
  key: string
  clientKey: string
  name: string
  project?: ClientValueProject
  docs: ClientValueDocument[]
  includeFallbackValue: boolean
}

const GENERIC_PROJECT_NAMES = new Set([
  'service quotation', 'service agreement', 'scope of work', 'sow', 'tax invoice', 'invoice',
])

const normalize = (value: unknown) => String(value ?? '').trim().toLocaleLowerCase().replace(/\s+/g, ' ')
const documentKey = (doc: ClientValueDocument) => `${doc.type}:${doc.id}`

function getClientKey(doc: ClientValueDocument) {
  const raw = doc.raw || {}
  return normalize(raw.client || raw.client_name || raw.client_email || raw.email || raw.client_id)
}

function getProjectName(doc: ClientValueDocument) {
  const raw = doc.raw || {}
  const project = raw.project
  const candidate = raw.project_title || raw.project_name || (typeof project === 'string' ? project : project?.title || project?.name)
  const name = normalize(candidate)
  if (!name || GENERIC_PROJECT_NAMES.has(name) || name.startsWith('project for ')) return ''
  if (name.startsWith('tax invoice') || name.startsWith('invoice -')) return ''
  return name
}

function latestFirst(a: ClientValueDocument, b: ClientValueDocument) {
  const aDate = new Date(a.published_at || a.date || 0).getTime() || 0
  const bDate = new Date(b.published_at || b.date || 0).getTime() || 0
  return bDate - aDate
}

function getGroupValue(group: ProjectDocumentGroup) {
  if (!group.includeFallbackValue) return { value: 0, source: null as ClientValueDocument | null }
  const positive = (doc: ClientValueDocument) => Math.max(0, Number(doc.amount) || 0)
  const groupDocs = group.docs.filter(doc => positive(doc) > 0)
  const quotations = groupDocs.filter(doc => doc.type === 'Quotation')
  const acceptedQuote = quotations
    .filter(doc => ['approved', 'signed', 'completed'].includes(String(doc.status).toLowerCase()))
    .sort(latestFirst)[0]
  const latestQuote = quotations.sort(latestFirst)[0]
  const agreements = groupDocs.filter(doc => doc.type === 'Agreement')
  const scopes = groupDocs.filter(doc => doc.type === 'SOW')
  const signedContract = [...agreements, ...scopes]
    .filter(doc => ['signed', 'completed', 'approved'].includes(String(doc.status).toLowerCase()))
    .sort(latestFirst)[0]
  const contracts = [...agreements, ...scopes].sort((a, b) => positive(b) - positive(a) || latestFirst(a, b))
  const invoices = groupDocs.filter(doc => doc.type === 'Invoice').sort((a, b) => positive(b) - positive(a) || latestFirst(a, b))

  const source = signedContract || acceptedQuote || contracts[0] || latestQuote || null
  if (source) return { value: positive(source), source }

  const projectBudget = Math.max(0, Number(group.project?.budget) || 0)
  if (projectBudget > 0) return { value: projectBudget, source: null }

  // If a group contains only invoices (often installment invoices), use the
  // largest invoice as a conservative fallback instead of summing installments.
  const invoiceFallback = invoices[0]
  return invoiceFallback ? { value: positive(invoiceFallback), source: invoiceFallback } : { value: 0, source: null }
}

export function getClientProjectValueSummary(
  documents: ClientValueDocument[],
  projects: ClientValueProject[] = [],
) {
  const groups = new Map<string, ProjectDocumentGroup>()
  const projectById = new Map<string, ClientValueProject>()
  const projectByClientAndName = new Map<string, ClientValueProject[]>()
  const projectsByClient = new Map<string, ClientValueProject[]>()

  const ensureGroup = (key: string, clientKey: string, name: string, project?: ClientValueProject) => {
    let group = groups.get(key)
    if (!group) {
      group = { key, clientKey, name: name || 'Unlinked project documents', project, docs: [], includeFallbackValue: true }
      groups.set(key, group)
    } else if (!group.project && project) {
      group.project = project
      group.name = project.title
    }
    return group
  }

  for (const project of projects) {
    projectById.set(project.id, project)
    const clientKey = normalize(project.client)
    const nameKey = `${clientKey}:${normalize(project.title)}`
    projectByClientAndName.set(nameKey, [...(projectByClientAndName.get(nameKey) || []), project])
    projectsByClient.set(clientKey, [...(projectsByClient.get(clientKey) || []), project])
    ensureGroup(`project:${project.id}`, clientKey, project.title, project)
  }

  const genericDocs: ClientValueDocument[] = []
  for (const doc of documents) {
    const raw = doc.raw || {}
    const clientKey = getClientKey(doc)
    const projectId = String(raw.project_id || raw.projectId || '').trim()
    const projectName = getProjectName(doc)

    if (projectId) {
      const project = projectById.get(projectId)
      ensureGroup(`project:${projectId}`, clientKey || normalize(project?.client), project?.title || projectName, project).docs.push(doc)
      continue
    }

    const namedProjectMatches = projectName
      ? projectByClientAndName.get(`${clientKey}:${projectName}`) || []
      : []
    if (namedProjectMatches.length === 1) {
      const project = namedProjectMatches[0]
      ensureGroup(`project:${project.id}`, clientKey, project.title, project).docs.push(doc)
      continue
    }
    const onlyClientProject = projectsByClient.get(clientKey) || []
    if (onlyClientProject.length === 1) {
      const project = onlyClientProject[0]
      ensureGroup(`project:${project.id}`, clientKey, project.title, project).docs.push(doc)
      continue
    }
    if (projectName) {
      const key = `legacy-project:${clientKey}:${projectName}`
      ensureGroup(key, clientKey, String(raw.project_title || raw.project_name || raw.project)).docs.push(doc)
      continue
    }

    genericDocs.push(doc)
  }

  const genericByClient = new Map<string, ClientValueDocument[]>()
  for (const doc of genericDocs) {
    const clientKey = getClientKey(doc)
    genericByClient.set(clientKey, [...(genericByClient.get(clientKey) || []), doc])
  }

  for (const [clientKey, clientDocs] of Array.from(genericByClient.entries())) {
    const clientGroups = Array.from(groups.values()).filter(group => group.clientKey === clientKey)
    if (clientGroups.length === 1) {
      clientGroups[0].docs.push(...clientDocs)
      continue
    }
    if (clientGroups.length === 0) {
      ensureGroup(`unlinked:${clientKey}`, clientKey, 'Unlinked project documents').docs.push(...clientDocs)
      continue
    }

    const unresolved: ClientValueDocument[] = []
    for (const doc of clientDocs) {
      const amount = Math.max(0, Number(doc.amount) || 0)
      const matches = amount > 0
        ? clientGroups.filter(group => group.docs.some(candidate => Math.abs((Number(candidate.amount) || 0) - amount) < 0.01))
        : []
      if (matches.length === 1) matches[0].docs.push(doc)
      else unresolved.push(doc)
    }
    if (unresolved.length > 0) {
      const group = ensureGroup(`ambiguous:${clientKey}`, clientKey, 'Documents needing a project link')
      group.includeFallbackValue = false
      group.docs.push(...unresolved)
    }
  }

  const contributionByDocument = new Map<string, number>()
  const projectNameByDocument = new Map<string, string>()
  let totalValue = 0
  let projectCount = 0

  for (const group of Array.from(groups.values())) {
    const { value, source } = getGroupValue(group)
    if (value > 0) {
      totalValue += value
      projectCount += 1
      if (source) contributionByDocument.set(documentKey(source), value)
    }
    group.docs.forEach(doc => projectNameByDocument.set(documentKey(doc), group.name))
  }

  return { totalValue, projectCount, contributionByDocument, projectNameByDocument }
}
