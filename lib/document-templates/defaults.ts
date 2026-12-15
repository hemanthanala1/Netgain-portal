import type { DocumentCategory, DocumentTemplate } from './types'

const styles = {
  netgain: ['Netgain', 'Branded letterhead with a compact title and aligned details.', '#2263c9', '#edf4ff'],
  modern: ['Modern', 'Soft heading band and a striped service table.', '#155d91', '#eaf6fc'],
  classic: ['Classic', 'Centred heading with ruled columns and boxed details.', '#126454', '#eff8f4'],
  letterhead: ['Letterhead', 'Company masthead and a slim document reference strip.', '#34449b', '#eef0ff'],
  business: ['Business', 'Prominent payment summary and highlighted recipient.', '#12468d', '#edf4ff'],
  minimal: ['Minimal', 'Monochrome typography and low-ink rules.', '#262626', '#f5f5f5'],
} as const

export type Layout = keyof typeof styles
const categories: DocumentCategory[] = ['Quotation', 'Invoice', 'SOW', 'Agreement']
const stamp = '2026-12-14T00:00:00Z'
export const SYSTEM_TEMPLATES: DocumentTemplate[] = categories.flatMap(category =>
  (Object.keys(styles) as Layout[]).filter(layout =>
    layout !== 'business' || category === 'Invoice' || category === 'Quotation'
  ).map(layout => {
    const [name, description, accentColor, bgBannerColor] = styles[layout]
    return {
      id: 'ng4-' + category.toLowerCase() + '-' + layout, category, layout,
      name, description, accentColor, bgBannerColor,
      isSystem: true, isActive: true, isDefault: layout === 'netgain',
      version: 4, createdAt: stamp, updatedAt: stamp,
    }
  })
)

// Resolve new draft defaults from the live registry. An explicitly selected
// template on an existing record is passed through by its editor.
export function draftTemplate(_category: DocumentCategory, _configured?: string): string {
  return 'default'
}

// Migrate the registry on read. Retire every prior built-in, preserve uploaded
// templates, and retain only valid category defaults and activation choices.
export function currentTemplates(stored: DocumentTemplate[]) {
  const custom = stored.filter(t => !t.isSystem && t.id.startsWith('tpl_'))
  const current = SYSTEM_TEMPLATES.map(t => {
    const saved = stored.find(s => s.id === t.id)
    return { ...t, isActive: saved?.isActive ?? true, isDefault: saved?.isDefault ?? false }
  })
  const all = [...current, ...custom]
  for (const category of categories) {
    const group = all.filter(t => t.category === category)
    const selected = group.find(t => t.isDefault && t.isActive && !t.archivedAt)
      || group.find(t => t.isActive && !t.archivedAt) || group[0]
    for (const t of group) t.isDefault = t === selected
    selected.isActive = true
  }
  return all
}

const netgainProjectPlan = {id:'netgain-project-30-20-50',name:'Netgain Project · 30 / 20 / 50',points:[
  {label:'Advance to start',pct:30},{label:'Midway milestone',pct:20},{label:'Final handover',pct:50},
]}
export function withNetgainProjectPlan<T>(saved:T[]|null|undefined) {
  const plans=saved ?? []
  return plans.some(plan=>(plan as {id?:string})?.id===netgainProjectPlan.id) ? plans : [...plans,netgainProjectPlan]
}

const toPaise = (n: number) => Math.round((Number.isFinite(n) ? n : 0)*100)
export function allocateMilestones(total: number, points?: {label:string; pct:number}[]) {
  if (!points?.length || points.some(p=>!p.label.trim() || !Number.isFinite(p.pct) || p.pct<=0 || p.pct>100)
    || Math.abs(points.reduce((sum,p)=>sum+p.pct,0)-100)>0.00001) return []
  const paise = toPaise(total)
  let allocated = 0, percentage = 0
  return points.map((point,index)=>{
    percentage += point.pct
    const cumulative = index === points.length-1 ? paise : Math.round(paise*percentage/100)
    const amount = (cumulative-allocated)/100
    allocated=cumulative
    return {...point,amount}
  })
}
