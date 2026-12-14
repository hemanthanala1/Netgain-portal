export const MAX_SERVICE_ROWS = 500
export const MAX_SERVICE_SHEET_BYTES = 2 * 1024 * 1024

type Category = { id: string; name: string }
type Cell = unknown
export type SheetService = {
  name: string
  pricing: 'fixed' | 'monthly'
  basePrice: number
  priceMin?: number
  priceMax?: number
  quotationPrice?: number
  catId: string
  timeline: string
  deliverables: string[]
  exclusions: string[]
  status: 'draft'
  sourceRow: number
}

const normalize = (value: unknown) => String(value ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase()
const headerKey = (value: unknown) => normalize(value).replace(/[^a-z0-9]/g, '')
export const serviceImportKey = (service: { name: string; catId: string }) =>
  JSON.stringify([service.catId, normalize(service.name)])

export function parseServiceCsv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, '')
  const rows: string[][] = []
  let row: string[] = []
  let value = ''
  let quoted = false
  let closed = false
  const pushCell = () => { row.push(value); value = ''; closed = false }
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { value += '"'; i++ }
      else if (c === '"') { quoted = false; closed = true }
      else value += c
    } else if (c === ',') {
      pushCell()
    } else if (c === '\r' || c === '\n') {
      if (c === '\r' && text[i + 1] === '\n') i++
      pushCell(); rows.push(row); row = []
    } else if (c === '"' && !value && !closed) {
      quoted = true
    } else if (closed || c === '"') {
      throw new Error(`Invalid quotes near CSV row ${rows.length + 1}. Export the sheet again as CSV UTF-8.`)
    } else value += c
  }
  if (quoted) throw new Error(`Unclosed quotes near CSV row ${rows.length + 1}.`)
  if (value || row.length || closed) { pushCell(); rows.push(row) }
  return rows
}

const aliases = {
  name: ['servicename','service','name'],
  category: ['category','servicecategory','categoryname','categoryid','catid'],
  pricing: ['pricing','billing','billingtype','pricingmodel','pricingtype','billingmodel'],
  basePrice: ['baseprice','basepriceinr','price','priceinr','rate','amount','baseamount'],
  priceMin: ['minimumprice','minprice','pricemin','minpriceinr'],
  priceMax: ['maximumprice','maxprice','pricemax','maxpriceinr'],
  quotationPrice: ['quotationprice','quoteprice','quotationpriceinr','quotepriceinr'],
  timeline: ['timeline','deliverytimeline','turnaround'],
  deliverables: ['deliverables','included','inclusions'],
  exclusions: ['exclusions','excluded','outofscope'],
} as const

function amount(value: Cell, label: string): number | undefined {
  if (value === null || value === undefined || value === '') return undefined
  if (typeof value !== 'number' && typeof value !== 'string') throw new Error(`${label} must be an INR amount.`)
  if (typeof value === 'string' && !value.trim()) return undefined
  const clean = typeof value === 'string' ? value.trim().replace(/^(?:₹|INR)\s*/i, '') : String(value)
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})(?:\.\d{1,2})?$/.test(clean)) {
    throw new Error(`${label} must be a non-negative INR amount with at most two decimals.`)
  }
  const n = Number(clean.replaceAll(',', ''))
  if (!Number.isFinite(n) || n > 1_000_000_000) throw new Error(`${label} is outside the allowed range.`)
  return n
}

type ServicePriceRange = { priceMin?: number | null; priceMax?: number | null }

export function resolveServiceImportRange(incoming: ServicePriceRange, existing?: ServicePriceRange) {
  const priceMin = incoming.priceMin ?? existing?.priceMin ?? undefined
  const priceMax = incoming.priceMax ?? existing?.priceMax ?? undefined
  if (priceMin !== undefined && priceMax !== undefined && priceMin > priceMax) {
    throw new Error(`Minimum Price (${priceMin}) cannot exceed Maximum Price (${priceMax}). Check both prices before importing.`)
  }
  return { priceMin, priceMax }
}

export function parseServiceSheet(rows: Cell[][], categories: Category[]) {
  const headerAt = rows.findIndex(row => row.some(cell => normalize(cell)))
  if (headerAt === -1) throw new Error('The sheet is empty. Download the template to get started.')
  if (headerAt > 9) throw new Error('Put the column headers on the first row.')
  const headings = rows[headerAt].map(headerKey)
  const fields = Object.keys(aliases) as (keyof typeof aliases)[]
  const indexes = Object.fromEntries(fields.map(key => {
    const matches = headings.flatMap((heading, i) => (aliases[key] as readonly string[]).includes(heading) ? [i] : [])
    if (matches.length > 1) throw new Error(`More than one column matches ${key}. Keep one column per field.`)
    return [key, matches[0] ?? -1]
  })) as Record<keyof typeof aliases, number>
  const required = { name: 'Service Name', category: 'Category', pricing: 'Pricing', basePrice: 'Base Price' } as const
  const missing = Object.entries(required).filter(([key]) => indexes[key as keyof typeof required] < 0).map(([, label]) => label)
  if (missing.length) throw new Error(`Missing columns: ${missing.join(', ')}. Use the downloadable template.`)
  const services: SheetService[] = []
  const errors: { row: number; message: string }[] = []
  const seen = new Set<string>()
  const usableRows = rows.slice(headerAt + 1).flatMap((row, i) => row.some(cell => normalize(cell)) ? [{row, number:headerAt + 2 + i}] : [])
  if (usableRows.length > MAX_SERVICE_ROWS) throw new Error(`Upload no more than ${MAX_SERVICE_ROWS} services per sheet.`)
  for (const {row, number} of usableRows) {
    const get = (key: keyof typeof aliases) => row[indexes[key]]
    try {
      const name = String(get('name') ?? '').trim()
      if (!name || name.length > 160) throw new Error('Enter a service name of up to 160 characters.')
      const category = normalize(get('category'))
      const candidates = categories.filter(c => normalize(c.id) === category || normalize(c.name) === category)
      if (candidates.length !== 1) throw new Error('Choose a category already in the Services Library.')
      const model = normalize(get('pricing'))
      const pricing = ['fixed','one time','one-time','one-time payment'].includes(model) ? 'fixed'
        : ['monthly','monthly recurring','recurring monthly','per month','/mo'].includes(model) ? 'monthly' : null
      if (!pricing) throw new Error('Pricing must be Fixed or Monthly.')
      const basePrice = amount(get('basePrice'), 'Base Price')
      if (basePrice === undefined) throw new Error('Enter a Base Price (use 0 if the service is free).')
      const priceMin = amount(get('priceMin'), 'Minimum Price')
      const priceMax = amount(get('priceMax'), 'Maximum Price')
      const quotationPrice = amount(get('quotationPrice'), 'Quotation Price')
      resolveServiceImportRange({ priceMin, priceMax })
      const list = (key: 'deliverables' | 'exclusions') => String(get(key) ?? '').split(/[|\n]+/).map(s => s.trim()).filter(Boolean)
      const service: SheetService = {name,pricing,basePrice,priceMin,priceMax,quotationPrice,catId:candidates[0].id,timeline:String(get('timeline') ?? '').trim(),deliverables:list('deliverables'),exclusions:list('exclusions'),status:'draft',sourceRow:number}
      const key = serviceImportKey(service)
      if (seen.has(key)) throw new Error('Duplicate service name in this category; keep one row per service.')
      seen.add(key)
      services.push(service)
    } catch (error) {
      errors.push({row:number,message:error instanceof Error ? error.message : 'Invalid row.'})
    }
  }
  if (!usableRows.length) throw new Error('No service rows found below the headers.')
  return {services,errors}
}
