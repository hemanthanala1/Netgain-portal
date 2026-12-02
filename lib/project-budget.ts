import { getTimeframeStart } from '@/lib/date-range-filter'

export type BudgetMode = 'fixed' | 'recurring_monthly'

export interface MonthlyBudgetEntry {
  /** Year-month identifier in YYYY-MM format, e.g. '2026-12' */
  month: string
  /** Allocated client budget for this month */
  budget: number
  /** Actual recorded spend / campaign cost for this month (optional) */
  spent?: number
  /** Optional campaign / billing notes for this month */
  notes?: string
  /** ISO timestamp of when this monthly entry was last updated */
  updated_at?: string
}

export interface ProjectBudgetFields {
  budgetMode?: BudgetMode
  monthlyBudgets?: MonthlyBudgetEntry[]
  budget?: number
  spent?: number
}

export interface ProjectBudgetSummary {
  mode: BudgetMode
  entries: MonthlyBudgetEntry[]
  totalBudget: number
  totalRecordedSpent: number
  activeMonthEntry: MonthlyBudgetEntry | null
  latestEntry: MonthlyBudgetEntry | null
  monthCount: number
}

const MONTH_KEY_RE = /^\d{4}-(0[1-9]|1[0-2])$/

export function getCurrentMonthKey(now: Date = new Date()): string {
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  return `${year}-${month}`
}

export function isValidMonthKey(month: string): boolean {
  return MONTH_KEY_RE.test(month.trim())
}

export function formatMonthKeyLabel(monthKey: string): string {
  const trimmed = (monthKey || '').trim()
  if (!MONTH_KEY_RE.test(trimmed)) return trimmed || 'Unknown Month'
  const [y, m] = trimmed.split('-').map(Number)
  const d = new Date(y, m - 1, 1)
  return d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
}

export function isRecurringBudgetProjectType(projectType?: string): boolean {
  if (!projectType) return false
  return /marketing|seo|social|ads|media|retainer|growth|ppc|performance|campaign/i.test(projectType)
}

export function normalizeMonthlyBudgets(raw: unknown): MonthlyBudgetEntry[] {
  if (!Array.isArray(raw)) return []
  const byMonth = new Map<string, MonthlyBudgetEntry>()

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const rawMonth = String((item as any).month || '').trim()
    if (!MONTH_KEY_RE.test(rawMonth)) continue
    const budgetVal = Math.max(0, Number((item as any).budget) || 0)
    const spentVal = Math.max(0, Number((item as any).spent) || 0)
    const notesVal = typeof (item as any).notes === 'string' ? (item as any).notes.trim() : ''
    const updatedAt = typeof (item as any).updated_at === 'string' ? (item as any).updated_at : undefined

    byMonth.set(rawMonth, {
      month: rawMonth,
      budget: budgetVal,
      spent: spentVal,
      ...(notesVal ? { notes: notesVal } : {}),
      ...(updatedAt ? { updated_at: updatedAt } : {}),
    })
  }

  return Array.from(byMonth.values()).sort((a, b) => b.month.localeCompare(a.month))
}

export function upsertMonthlyBudgetEntry(
  entries: MonthlyBudgetEntry[],
  nextEntry: MonthlyBudgetEntry
): MonthlyBudgetEntry[] {
  const normalizedMonth = (nextEntry.month || '').trim()
  if (!MONTH_KEY_RE.test(normalizedMonth)) {
    return normalizeMonthlyBudgets(entries)
  }

  const next: MonthlyBudgetEntry = {
    month: normalizedMonth,
    budget: Math.max(0, Number(nextEntry.budget) || 0),
    spent: Math.max(0, Number(nextEntry.spent) || 0),
    ...(nextEntry.notes?.trim() ? { notes: nextEntry.notes.trim() } : {}),
    updated_at: nextEntry.updated_at || new Date().toISOString(),
  }

  const filtered = entries.filter((e) => e.month !== normalizedMonth)
  return normalizeMonthlyBudgets([next, ...filtered])
}

export function removeMonthlyBudgetEntry(
  entries: MonthlyBudgetEntry[],
  monthKey: string
): MonthlyBudgetEntry[] {
  return normalizeMonthlyBudgets(entries.filter((e) => e.month !== monthKey))
}

export function getProjectBudgetSummary(
  project: ProjectBudgetFields | null | undefined,
  now: Date = new Date()
): ProjectBudgetSummary {
  const entries = normalizeMonthlyBudgets(project?.monthlyBudgets)
  const mode: BudgetMode =
    project?.budgetMode === 'recurring_monthly' || (project?.budgetMode !== 'fixed' && entries.length > 0)
      ? 'recurring_monthly'
      : 'fixed'

  const currentKey = getCurrentMonthKey(now)
  const latestEntry = entries[0] || null
  const activeMonthEntry = entries.find((e) => e.month === currentKey) || latestEntry

  if (mode === 'recurring_monthly') {
    const totalBudget =
      entries.length > 0
        ? entries.reduce((sum, e) => sum + (Number(e.budget) || 0), 0)
        : Math.max(0, Number(project?.budget) || 0)
    const totalRecordedSpent =
      entries.length > 0
        ? entries.reduce((sum, e) => sum + (Number(e.spent) || 0), 0)
        : Math.max(0, Number(project?.spent) || 0)

    return {
      mode,
      entries,
      totalBudget,
      totalRecordedSpent,
      activeMonthEntry,
      latestEntry,
      monthCount: entries.length,
    }
  }

  return {
    mode: 'fixed',
    entries,
    totalBudget: Math.max(0, Number(project?.budget) || 0),
    totalRecordedSpent: Math.max(0, Number(project?.spent) || 0),
    activeMonthEntry: null,
    latestEntry: null,
    monthCount: entries.length,
  }
}

export function hydrateProjectBudgetFields(
  rawStack: unknown,
  fallbackBudget = 0,
  fallbackSpent = 0
): {
  budgetMode: BudgetMode
  monthlyBudgets: MonthlyBudgetEntry[]
  budget: number
  spent: number
} {
  let extra: any = {}
  if (rawStack && typeof rawStack === 'string') {
    try {
      extra = JSON.parse(rawStack) || {}
    } catch {
      extra = {}
    }
  } else if (rawStack && typeof rawStack === 'object') {
    extra = rawStack
  }

  const entries = normalizeMonthlyBudgets(extra.monthlyBudgets)
  const rawMode: BudgetMode =
    extra.budgetMode === 'recurring_monthly' || (extra.budgetMode !== 'fixed' && entries.length > 0)
      ? 'recurring_monthly'
      : 'fixed'

  const summary = getProjectBudgetSummary({
    budgetMode: rawMode,
    monthlyBudgets: entries,
    budget: extra.budget !== undefined ? Number(extra.budget) : fallbackBudget,
    spent: extra.spent !== undefined ? Number(extra.spent) : fallbackSpent,
  })

  return {
    budgetMode: summary.mode,
    monthlyBudgets: summary.entries,
    budget: summary.totalBudget,
    spent: summary.totalRecordedSpent > 0 ? summary.totalRecordedSpent : Math.max(0, Number(extra.spent ?? fallbackSpent) || 0),
  }
}

export function getProjectBudgetForTimeframe(
  project: ProjectBudgetFields & { created_at?: string; created?: string; start_date?: string; startDate?: string },
  range: string,
  now: Date = new Date()
): { budget: number; spent: number; matchedMonths: number } {
  const summary = getProjectBudgetSummary(project, now)
  if (summary.mode !== 'recurring_monthly' || summary.entries.length === 0) {
    return {
      budget: summary.totalBudget,
      spent: summary.totalRecordedSpent,
      matchedMonths: 0,
    }
  }

  if (!range || range === 'all') {
    return {
      budget: summary.totalBudget,
      spent: summary.totalRecordedSpent,
      matchedMonths: summary.entries.length,
    }
  }

  const start = getTimeframeStart(range, now)
  if (!start) {
    return {
      budget: summary.totalBudget,
      spent: summary.totalRecordedSpent,
      matchedMonths: summary.entries.length,
    }
  }

  const startMonthNum = start.getFullYear() * 12 + start.getMonth()
  const endMonthNum = now.getFullYear() * 12 + now.getMonth()

  const matched = summary.entries.filter((entry) => {
    if (!MONTH_KEY_RE.test(entry.month)) return false
    const [y, m] = entry.month.split('-').map(Number)
    const entryMonthNum = y * 12 + (m - 1)
    return entryMonthNum >= startMonthNum && entryMonthNum <= endMonthNum
  })

  return {
    budget: matched.reduce((sum, e) => sum + (Number(e.budget) || 0), 0),
    spent: matched.reduce((sum, e) => sum + (Number(e.spent) || 0), 0),
    matchedMonths: matched.length,
  }
}
