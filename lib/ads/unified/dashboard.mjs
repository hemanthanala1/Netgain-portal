// One authorized report, one worksheet. Only project fields used by the
// interactive charts. Never send arbitrary source cells or other uploads.
import { fields, platforms } from './fields.mjs'
import { outcome, symbol } from './analyzer.mjs'

const dimensions = {
  campaign:'campaign', adset:'group', ad:'ad', age:'age', gender:'gender',
  placement:'placement', region:'region', objective:'objective'
}
const measures = {
  spend:'spend', impr:'impressions', reach:'reach', lpv:'lpv',
  purchases:'purchases', revenue:'revenue', engagements:'engagements',
  video:'videoViews', messages:'messages'
}
const finite = Number.isFinite

export function dashboard(doc, requested) {
  const legacy = doc.sheets[0]?.sheet === 'Legacy import'
  const bySheet = new Map()
  for (const r of doc.rows) {
    if (r.total) continue
    if (!bySheet.has(r.sheet)) bySheet.set(r.sheet, [])
    bySheet.get(r.sheet).push(r)
  }
  const options = []
  for (const [i, rows] of bySheet) {
    if (new Set(rows.map(r => r.currency)).size !== 1 ||
        new Set(rows.map(r => r.platform)).size !== 1) continue
    if (!rows.some(r => finite(r.m.spend) || finite(r.m.impressions) || finite(r.m.clicks))) continue
    const sheet = doc.sheets[i]
    const canExport = !legacy && !sheet.cols.some(c => c.date)
      && ['campaign','spend'].every(k => sheet.cols.some(c => c.id === k))
      && rows[0].currency !== 'N/A' && rows.every(r => r.m.campaign && finite(r.m.spend))
    options.push({i, name:sheet.sheet, canExport})
  }
  const selected = requested ? options.find(s => s.i === Number(requested)) :
    options.find(s => s.canExport) || options[0]
  if (!selected) return null
  const rows = bySheet.get(selected.i)
  const sheet = doc.sheets[selected.i]
  const present = new Set()
  for (const r of rows) for (const [k,v] of Object.entries(r.m)) {
    if (v != null && v !== '') present.add(k)
  }
  const result = outcome(rows, Object.fromEntries([...present].map(k => [k, true])))
  const click = ['linkClicks','clicks','outboundClicks','allClicks'].find(k => present.has(k))
  const map = {...dimensions, ...measures}
  map.ad = ['ad','creative','headline1','post'].find(k => present.has(k))
  if (click) map[click === 'linkClicks' ? 'clicksLink' : click === 'outboundClicks' ? 'clicksOut' : 'clicksAll'] = click
  // Use exactly the same objective and click basis as the analyzed workbook.
  // Historical untyped results are events, never assume they are leads.
  const key = result.name === 'Leads' ? 'leads' : result.key === 'purchases' ? 'purchases' : 'results'
  // Preserve the row's actual generic outcome and type, rather than treating
  // unselected types as zero or hiding the reach rows from the breakdown.
  if (present.has('results')) map.results = 'results'
  else if (result.key && !result.onlyReach) map[key] = result.key
  if (present.has('leads')) map.leads = 'leads'
  const pairs = Object.entries(map).filter(([,id]) => present.has(id))
  const resultColumn=pairs.find(([k])=>k==='results')
  const columns = ['date','dateEnd', ...pairs.map(([k]) => k), ...(resultColumn?['resultType']:[])]
  const values = rows.map(r => [
    r.from, r.to, ...pairs.map(([k,id]) => {
      if (Object.hasOwn(dimensions,k)) return String(r.m[id] ?? '')
      return finite(r.m[id]) ? r.m[id] : null
    }), ...(resultColumn?[resultColumn[1]==='results'?String(r.m.indicator??''):result.name]:[])
  ])
  const mapping = legacy ? [...present].filter(k => fields[k]).map(k => [fields[k].label, fields[k].label]) :
    sheet.cols.map(c => [c.h, fields[c.id]?.label || 'Unmapped'])
  const {currency,platform} = rows[0]
  return {selected, options, columns, values, mapping, legacy,
    currency:symbol(currency) || (currency === 'N/A' ? '' : currency),
    platform:platforms[platform]?.[0] || platform}
}

// Expand the compact response once, then all four views filter in memory.
export function expandDashboard(data) {
  const {columns,values,currency,mapping} = data
  const rows = values.map(row => Object.fromEntries(columns.map((k,i) => [k,row[i]])))
  const dim = Object.fromEntries(Object.keys(dimensions).map(k => [k,columns.includes(k)]))
  const has = Object.fromEntries(columns.filter(k => k!=='resultType' && !Object.hasOwn(dimensions,k)).map(k => [k,true]))
  has.hasClicks = !!(has.clicksLink || has.clicksAll || has.clicksOut)
  has.showResults = !!has.results
  const dateList = [...new Set(rows.map(r => r.date).filter(Boolean))].sort()
  dim.date = dateList.length > 0
  return {rows, currency, dim, has, dateList, mapping, legacy:data.legacy}
}
