export type TimeframeKey = '7' | 'mtd' | '30' | '90' | '365' | 'all'

export const TIMEFRAME_OPTIONS: { label: string; shortLabel: string; value: TimeframeKey }[] = [
  { label: 'Last 7 Days', shortLabel: '7D', value: '7' },
  { label: 'This Month', shortLabel: 'MTD', value: 'mtd' },
  { label: 'Last 30 Days', shortLabel: '30D', value: '30' },
  { label: 'Last 90 Days', shortLabel: '90D', value: '90' },
  { label: 'This Year', shortLabel: 'YTD', value: '365' },
  { label: 'All Time', shortLabel: 'All', value: 'all' },
]

export function parseRecordDate(raw: unknown): Date | null {
  if (!raw) return null
  if (raw instanceof Date) {
    return Number.isNaN(raw.getTime()) ? null : raw
  }
  const str = String(raw).trim()
  if (!str) return null
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(str)
    ? new Date(`${str}T12:00:00`)
    : new Date(str)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

export function getFirstValidDate(candidates: Array<unknown>): Date | null {
  for (const candidate of candidates) {
    const d = parseRecordDate(candidate)
    if (d) return d
  }
  return null
}

export function getTimeframeStart(range: string, now = new Date()): Date | null {
  switch (range) {
    case '7': {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6)
      d.setHours(0, 0, 0, 0)
      return d
    }
    case 'mtd': {
      const d = new Date(now.getFullYear(), now.getMonth(), 1)
      d.setHours(0, 0, 0, 0)
      return d
    }
    case '30': {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29)
      d.setHours(0, 0, 0, 0)
      return d
    }
    case '90': {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 89)
      d.setHours(0, 0, 0, 0)
      return d
    }
    case '365': {
      const d = new Date(now.getFullYear(), 0, 1)
      d.setHours(0, 0, 0, 0)
      return d
    }
    case 'all':
    default:
      return null
  }
}

export function isWithinTimeframe(
  candidates: Array<unknown>,
  range: string,
  now = new Date()
): boolean {
  if (range === 'all') return true
  const start = getTimeframeStart(range, now)
  if (!start) return true

  const recordDate = getFirstValidDate(candidates)
  if (!recordDate) return false

  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999)
  return recordDate.getTime() >= start.getTime() && recordDate.getTime() <= end.getTime()
}

export function getTimeframeOption(range: string) {
  return TIMEFRAME_OPTIONS.find((r) => r.value === range) || TIMEFRAME_OPTIONS[3]
}

export interface SeriesBucket<T> {
  label: string
  start: Date
  end: Date
  items: T[]
}

/**
 * Partition dated records into readable chronological buckets tailored to the chosen timeframe:
 * - 7D: 7 daily buckets
 * - MTD / 30D: 5-6 multi-day buckets spanning the window
 * - 90D: 3 calendar month buckets
 * - This Year (365): Jan through current month
 * - All Time: last 6-12 months (or active span up to 12 months)
 */
export function buildTimeframeBuckets<T>(
  records: T[],
  range: string,
  getDate: (item: T) => Date | null,
  now = new Date()
): SeriesBucket<T>[] {
  const dated = records
    .map((item) => ({ item, d: getDate(item) }))
    .filter((x): x is { item: T; d: Date } => x.d !== null)

  if (range === '7') {
    const buckets: SeriesBucket<T>[] = []
    for (let i = 6; i >= 0; i--) {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i, 0, 0, 0, 0)
      const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i, 23, 59, 59, 999)
      buckets.push({
        label: start.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
        start,
        end,
        items: dated.filter((x) => x.d >= start && x.d <= end).map((x) => x.item),
      })
    }
    return buckets
  }

  if (range === 'mtd' || range === '30') {
    const startDate =
      range === 'mtd'
        ? new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0)
        : new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29, 0, 0, 0, 0)
    const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999)
    const totalDays = Math.max(1, Math.round((todayEnd.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)) + 1)
    const sliceCount = Math.min(6, Math.max(1, totalDays))
    const stepDays = Math.max(1, Math.ceil(totalDays / sliceCount))

    const buckets: SeriesBucket<T>[] = []
    let cursor = new Date(startDate)
    while (cursor <= todayEnd) {
      const bStart = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate(), 0, 0, 0, 0)
      const rawEnd = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + stepDays - 1, 23, 59, 59, 999)
      const bEnd = rawEnd > todayEnd ? todayEnd : rawEnd
      const label =
        bStart.getDate() === bEnd.getDate() && bStart.getMonth() === bEnd.getMonth()
          ? bStart.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
          : `${bStart.getDate()}–${bEnd.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`
      buckets.push({
        label,
        start: bStart,
        end: bEnd,
        items: dated.filter((x) => x.d >= bStart && x.d <= bEnd).map((x) => x.item),
      })
      cursor = new Date(bEnd.getFullYear(), bEnd.getMonth(), bEnd.getDate() + 1, 0, 0, 0, 0)
    }
    return buckets
  }

  // Monthly buckets for 90D, This Year (365), and All Time
  const months: string[] = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  let monthStarts: Date[] = []

  if (range === '90') {
    for (let i = 2; i >= 0; i--) {
      monthStarts.push(new Date(now.getFullYear(), now.getMonth() - i, 1))
    }
  } else if (range === '365') {
    for (let m = 0; m <= now.getMonth(); m++) {
      monthStarts.push(new Date(now.getFullYear(), m, 1))
    }
  } else {
    // 'all': show up to 12 most recent months covering the earliest record (min 6 months)
    const minDate = dated.reduce<Date | null>((acc, x) => (!acc || x.d < acc ? x.d : acc), null)
    const monthsSpan = minDate
      ? (now.getFullYear() - minDate.getFullYear()) * 12 + (now.getMonth() - minDate.getMonth()) + 1
      : 6
    const count = Math.min(12, Math.max(6, monthsSpan))
    for (let i = count - 1; i >= 0; i--) {
      monthStarts.push(new Date(now.getFullYear(), now.getMonth() - i, 1))
    }
  }

  return monthStarts.map((mStart) => {
    const start = new Date(mStart.getFullYear(), mStart.getMonth(), 1, 0, 0, 0, 0)
    const end = new Date(mStart.getFullYear(), mStart.getMonth() + 1, 0, 23, 59, 59, 999)
    const yearSuffix = mStart.getFullYear() !== now.getFullYear() ? ` '${String(mStart.getFullYear()).slice(2)}` : ''
    return {
      label: `${months[mStart.getMonth()]}${yearSuffix}`,
      start,
      end,
      items: dated.filter((x) => x.d >= start && x.d <= end).map((x) => x.item),
    }
  })
}
