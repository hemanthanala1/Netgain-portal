import type { DocumentCategory, DocumentTemplate } from './types'

const stamp = '2026-12-14T00:00:00.000Z'
export const STUDIO_TEMPLATES: DocumentTemplate[] = (['Quotation', 'Invoice', 'SOW', 'Agreement'] as const).flatMap(category => [
  {id: `${category.toLowerCase()}-studio-v2`, name:'Netgain Studio', description:'Netgain letterhead, clear document metadata and an accent summary.', accentColor:'#285747', bgBannerColor:'#eef5f1', isDefault:true},
  {id: `${category.toLowerCase()}-print-v2`, name:'Print Clean', description:'High-contrast, low-ink A4 with the same fields and pagination.', accentColor:'#222222', bgBannerColor:'#f4f4f4', isDefault:false},
].map(layout => ({...layout,category,isSystem:true,isActive:true,version:1,createdAt:stamp,updatedAt:stamp})))

const superseded = new Set(['quotation-classic-blue','quotation-minimal','invoice-upi-payment','invoice-classic-blue','sow-professional','agreement-standard','modern','default','corporate','minimal','elegant'])
export function modernDraftTemplate(category: DocumentCategory, configured?: string) {
  return configured && !superseded.has(configured) ? configured : `${category.toLowerCase()}-studio-v2`
}
export function isLegacyPickerTemplate(category: DocumentCategory | undefined, id: string) {
  return Boolean(category) && superseded.has(id)
}
export function isStudioTemplate(id: string | undefined) { return STUDIO_TEMPLATES.some(t => t.id === id) }

export function mergeStudioTemplates(templates: DocumentTemplate[]) {
  const ids = new Set(templates.map(t=>t.id))
  return [...templates,...STUDIO_TEMPLATES.filter(t=>!ids.has(t.id))]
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
