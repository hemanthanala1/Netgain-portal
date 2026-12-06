export function hasPermission(permissions: string[], module: string, operation: string): boolean {
  return permissions.includes('all')
    || permissions.includes(module)
    || permissions.includes(`${module}:${operation}`)
}

export function togglePermission(
  permissions: string[],
  module: string,
  operation: string,
  modules: string[],
  operations: string[]
): string[] {
  let next = [...permissions]

  if (next.includes('all')) {
    next = modules.flatMap(item => operations.map(action => `${item}:${action}`))
  }

  if (next.includes(module)) {
    next = next.filter(permission => permission !== module)
    next.push(...operations.map(action => `${module}:${action}`))
  }

  const permission = `${module}:${operation}`
  return next.includes(permission)
    ? next.filter(item => item !== permission)
    : [...next, permission]
}

const routePermissions: Array<{ prefix: string; module: string }> = [
  { prefix: '/ai-hub/skills', module: 'ai_skills' },
  { prefix: '/ai-hub/prompts', module: 'ai_prompts' },
  { prefix: '/ai-hub/knowledge', module: 'ai_knowledge' },
  { prefix: '/ai-hub/providers', module: 'ai_providers' },
  { prefix: '/campaign-strategy', module: 'campaign_strategy' },
  { prefix: '/communications', module: 'communications' },
  { prefix: '/documents', module: 'documents' },
  { prefix: '/meetings', module: 'meetings' },
  { prefix: '/projects', module: 'projects' },
  { prefix: '/services', module: 'services' },
  { prefix: '/marketing', module: 'marketing' },
  { prefix: '/settings', module: 'settings' },
  { prefix: '/support', module: 'support' },
  { prefix: '/reports', module: 'ads' },
  { prefix: '/finance', module: 'finance' },
  { prefix: '/ai-hub', module: 'ai_hub' },
  { prefix: '/team', module: 'team' },
  { prefix: '/prd', module: 'prd' },
  { prefix: '/crm', module: 'crm' },
]

export function getRequiredModuleForPathname(pathname: string): string | null | undefined {
  if (pathname === '/dashboard' || pathname === '/profile') return null

  const match = routePermissions.find(({ prefix }) =>
    pathname === prefix || pathname.startsWith(`${prefix}/`)
  )

  return match?.module
}
