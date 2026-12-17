import { ingestAdsReport, normHeader, parseNumber, toISODate } from './parser'
import type { GoogleInsightDataset, GoogleInsightRow, GoogleMetric, GoogleReportBundle, GoogleReportKind, ParsedAdsReportData } from './types'

export const GOOGLE_KIND_LABELS: Record<GoogleReportKind, string> = {
  performance: 'Performance', keywords: 'Keywords', 'search-terms': 'Search terms',
  audiences: 'Audiences', auction: 'Auction insights', demographics: 'Demographics',
  devices: 'Devices', locations: 'Locations', placements: 'Placements'
}

const METRIC_HEADERS: Record<GoogleMetric, RegExp> = {
  spend: /^(cost|amount spent)( inr| usd| eur| gbp)?$/,
  impressions: /^(impr|impressions)$/,
  clicks: /^clicks$/,
  conversions: /^conversions$/,
  value: /^(conv value|conversion value|total conv value)$/,
  interactions: /^interactions$/,
  viewThrough: /^(view through conv|view through conversions)$/
}
const metricKeys = Object.keys(METRIC_HEADERS) as GoogleMetric[]
const metricFor = (header: string) => metricKeys.find(k => METRIC_HEADERS[k].test(normHeader(header)))
const datedHeader = (header: string) => header.match(/^(\d{4}-\d{2}-\d{2})[ _]+(.+)$/)
const clean = (v: unknown) => String(v ?? '').trim()
const isTotal = (v: string) => /^(?:grand\s+)?total(?:\s*:|$|\s+account\b|\s+campaign\b|\s+search\b)/i.test(v)
const currencySymbol: Record<string, string> = { INR: '₹', USD: '$', EUR: '€', GBP: '£' }

function determineKind(headers: string[], name: string): GoogleReportKind {
  const h = headers.map(normHeader)
  const has = (re: RegExp) => h.some(x => re.test(x))
  if (has(/^(display url domain|domain)$/) && has(/impr share|impression share|overlap rate/)) return 'auction'
  // Basic Reporting can itself be segmented by search keyword; its date-pivot columns identify it.
  if (headers.some(x => datedHeader(x)) && /basic|performance|campaign|ad report/i.test(name)) return 'performance'
  if (has(/^search term$/)) return 'search-terms'
  if (has(/^(audience segment|audience)$/)) return 'audiences'
  if (has(/^(age|gender|parental status|household income)( range)?$/)) return 'demographics'
  if (has(/^device$/)) return 'devices'
  if (has(/^(location|city|country|region|user location|matched location|most specific location)$/)) return 'locations'
  if (has(/^(placement|where ads showed)$/)) return 'placements'
  if (has(/^(search keyword|keyword)$/)) return 'keywords'
  return 'performance'
}

export function parseGoogleDataset(name: string, matrix: unknown[][]): GoogleInsightDataset {
  let best = -1, headerIndex = -1
  matrix.slice(0, 30).forEach((row, i) => {
    const headers = row.map(clean)
    const score = headers.filter(h => metricFor(h) || (datedHeader(h) && metricFor(datedHeader(h)![2])) ||
      /^(campaign|ad group|search keyword|search term|audience segment|display url domain|device|age|gender|location|day|date)$/.test(normHeader(h)) ||
      /impr share|overlap rate|position above rate|outranking share/.test(normHeader(h))).length
    if (score > best) { best = score; headerIndex = i }
  })
  if (best < 2) throw new Error(`${name}: no recognizable Google Ads header found.`)
  const headers = matrix[headerIndex].map(clean)
  const norm = headers.map(normHeader)
  const kind = determineKind(headers, name)
  const body = matrix.slice(headerIndex + 1).filter(r => r.some(c => clean(c)) && !isTotal(clean(r[0])))
  const index = (re: RegExp) => norm.findIndex(h => re.test(h))
  const campaignCol = index(/^campaign( name)?$/)
  const groupCol = index(/^ad group( name)?$/)
  const currencyCol = index(/^currency( code)?$/)
  const dayCol = index(/^(day|date)$/)
  const labelPatterns: Record<GoogleReportKind, RegExp> = {
    performance: /^(campaign|campaign name|ad group|ad group name)$/,
    keywords: /^(search keyword|keyword)$/, 'search-terms': /^search term$/,
    audiences: /^(audience segment|audience)$/, auction: /^(display url domain|domain)$/,
    demographics: /^(age|gender|parental status|household income)( range)?$/,
    devices: /^device$/, locations: /^(location|city|country|region|user location|matched location|most specific location)$/,
    placements: /^(placement|where ads showed)$/
  }
  const labelCols = norm.map((h,i) => labelPatterns[kind].test(h) ? i : -1).filter(i=>i>=0)
  if (kind === 'performance') labelCols.splice(1)
  const metricCols = headers.flatMap((h,i) => {
    const dated = datedHeader(h)
    const key = metricFor(dated ? dated[2] : h)
    return key ? [{ i, key, date: dated?.[1] || '' }] : []
  })
  if (!metricCols.length && kind !== 'auction') throw new Error(`${name}: no additive metrics (Cost, Impr., Clicks, Conversions) were found.`)
  const dateKeys = [...new Set(metricCols.map(c=>c.date).filter(Boolean))].sort()
  const currencies = [...new Set(body.map(r=>clean(r[currencyCol]).toUpperCase()).filter(Boolean))]
  if (currencies.length > 1) throw new Error(`${name}: multiple currencies found; export one currency at a time.`)
  const currencyHint = headers.find(h=>/cost.*(USD|EUR|GBP|INR)/i.test(h))?.match(/(USD|EUR|GBP|INR)/i)?.[1]?.toUpperCase()
  const code=currencies[0] || currencyHint
  const currency = code ? currencySymbol[code] || code+' ' : '₹'
  const rows: GoogleInsightRow[] = []
  for (const r of body) {
    if ([campaignCol, groupCol, ...labelCols].some(i=>i>=0 && isTotal(clean(r[i])))) continue
    const campaign = clean(r[campaignCol]), adGroup = clean(r[groupCol])
    const label = labelCols.map(i=>clean(r[i])).filter(Boolean).join(' / ') || campaign || adGroup || (kind === 'performance' ? 'Account' : '')
    if (!label) continue
    const details: Record<string,string> = {}
    headers.forEach((h,i) => {
      if (!h || metricCols.some(c=>c.i===i) || [campaignCol,groupCol,currencyCol,dayCol,...labelCols].includes(i) || datedHeader(h)) return
      const v = clean(r[i])
      if (v && v !== '--' && v !== ' --') details[h] = v
    })
    for (const date of dateKeys.length ? dateKeys : [dayCol >=0 ? toISODate(r[dayCol]) : '']) {
      const metrics: GoogleInsightRow['metrics'] = {}
      for (const col of metricCols) {
        if (dateKeys.length && col.date !== date) continue // never sum wide totals along with individual days
        const v = parseNumber(r[col.i])
        if (v !== null) metrics[col.key] = v
      }
      if (Object.keys(metrics).length || kind === 'auction') rows.push({ label, campaign, adGroup, date, metrics, details })
    }
  }
  if (!rows.length) throw new Error(`${name}: no usable rows were found.`)
  if (rows.length > 30000) throw new Error(`${name}: more than 30,000 data rows after date expansion. Export a shorter period.`)
  const range = matrix.slice(0,headerIndex).map(r=>r.map(clean).join(' ')).join(' ').match(/([A-Za-z]+ \d{1,2}, \d{4}|\d{4}-\d{2}-\d{2})\s*[-–—]\s*([A-Za-z]+ \d{1,2}, \d{4}|\d{4}-\d{2}-\d{2})/)
  const dates = rows.map(r=>r.date).filter(Boolean).sort()
  const actualMetrics = metricKeys.filter(k=>rows.some(r=>r.metrics[k] !== undefined))
  const overlapRisk = norm.includes('click type') || norm.includes('conversion action')
  return { name, kind, currency, periodStart: (range && toISODate(range[1])) || dates[0] || null,
    periodEnd: (range && toISODate(range[2])) || dates.at(-1) || null, overlapRisk, metrics: actualMetrics, rows }
}

export function googleTotals(rows: GoogleInsightRow[]) {
  const values: Partial<Record<GoogleMetric, number>> = {}
  for (const row of rows) for (const key of metricKeys) {
    const v = row.metrics[key]
    if (v !== undefined) values[key] = (values[key] ?? 0) + v
  }
  const ratio = (a?:number,b?:number, scale=1) => a !== undefined && b !== undefined && b > 0 ? a / b * scale : null
  return {...values, ctr: ratio(values.clicks,values.impressions,100), cpc: ratio(values.spend,values.clicks),
    cpm: ratio(values.spend,values.impressions,1000), cpa: ratio(values.spend,values.conversions),
    cvr: ratio(values.conversions,values.clicks,100), roas: ratio(values.value,values.spend)}
}

export function bundleGoogleDatasets(datasets: GoogleInsightDataset[]): ParsedAdsReportData {
  // Never sum the different templates; prefer a genuine performance export.
  const performance = datasets.map((d,i)=>({d,i})).filter(({d})=>d.kind==='performance')
  const ranked = performance.filter(({d})=>!d.overlapRisk).sort((a,b)=>Number(b.d.metrics.includes('spend'))-Number(a.d.metrics.includes('spend')) || b.d.metrics.length-a.d.metrics.length)
  const keywordIndex = datasets.findIndex(d=>d.kind==='keywords' || d.kind==='search-terms')
  const primaryIndex = ranked[0]?.i ?? (keywordIndex>=0 ? keywordIndex : performance[0]?.i ?? -1)
  if (primaryIndex < 0) throw new Error('Include a Basic Reporting, campaign performance, or search keyword export for the overview.')
  const primary = datasets[primaryIndex]
  if (datasets.some(d=>d.kind!=='auction' && d.currency!==primary.currency)) throw new Error('Files use different currencies. Select exports from the same account.')
  if (datasets.some(d=>(d.periodStart && primary.periodStart && d.periodStart!==primary.periodStart) || (d.periodEnd && primary.periodEnd && d.periodEnd!==primary.periodEnd))) {
    throw new Error('Files cover different reporting periods. Export all templates using the same date range.')
  }
  const warnings = []
  if (primary.kind !== 'performance') warnings.push('Overview uses keyword/search-term coverage only; it is not an account total. Upload a Basic Reporting export for complete performance.')
  if (datasets.some(d=>d.overlapRisk)) warnings.push('Click-type or conversion-action segmentation can repeat impressions or delivery metrics. Use an unsegmented campaign export for account-wide totals.')
  if (datasets.some(d=>d.kind==='audiences')) warnings.push('Audience segments can overlap. Their metrics are not added to overview totals.')
  if (performance.length>1) warnings.push('Only the selected primary performance export contributes to overview totals. Other files remain separate.')
  const allHeaders = ['Campaign name','Ad set name','Day','Amount spent','Impressions','Clicks','Results','Revenue']
  const data = primary.rows.map(r=>[r.campaign || r.label, r.adGroup, r.date, r.metrics.spend, r.metrics.impressions,r.metrics.clicks,r.metrics.conversions,r.metrics.value])
  const available = [true,primary.rows.some(r=>!!r.adGroup),primary.rows.some(r=>!!r.date),...(['spend','impressions','clicks','conversions','value'] as GoogleMetric[]).map(k=>primary.metrics.includes(k))]
  const parsed = ingestAdsReport(allHeaders.filter((_,i)=>available[i]),data.map(r=>r.filter((_,i)=>available[i])), {source:'file',name:primary.name})
  if (!parsed.data) throw new Error(parsed.error || 'Unable to normalize performance export.')
  const bundle: GoogleReportBundle = {datasets,primaryIndex,warnings}
  return {...parsed.data, currency:primary.currency, google:bundle, rawRows:[]}
}
