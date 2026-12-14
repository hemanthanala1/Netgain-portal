import type { DocumentCategory, DocumentTemplate } from './types'

const DEFINITION = {
  Quotation:{base:'quotation-classic-blue',id:'quotation-netgain-classic-v3',accent:'#2478ed',banner:'#eaf3ff'},
  Invoice:{base:'invoice-upi-payment',id:'invoice-netgain-classic-v3',accent:'#15945b',banner:'#eaf8f0'},
  SOW:{base:'sow-professional',id:'sow-netgain-classic-v3',accent:'#2478ed',banner:'#eaf3ff'},
  Agreement:{base:'agreement-standard',id:'agreement-netgain-classic-v3',accent:'#15945b',banner:'#eaf8f0'},
} as const
const stamp='2026-12-14T00:00:00Z'
const pilot=/^(quotation|invoice|sow|agreement)-(studio|print)-v2$/
const legacyAliases=new Set(['default','modern'])
export const isRetiredPilot=(id:string)=>pilot.test(id)
export const isRefreshedClassic=(id?:string)=>Object.values(DEFINITION).some(d=>d.id===id)
export function classicDraftTemplate(category:DocumentCategory,configured?:string) {
  const spec=DEFINITION[category]
  return configured && configured!==spec.base && !legacyAliases.has(configured) && !isRetiredPilot(configured)
    ? configured : spec.id
}
export const CLASSIC_REFRESH_TEMPLATES: DocumentTemplate[] = Object.entries(DEFINITION).map(([category,d])=>({
  id:d.id,category:category as DocumentCategory,name:'Netgain Classic · Refined',
  description:'Original Netgain colours, header and layout, with corrected terms and better page breaks.',
  accentColor:d.accent,bgBannerColor:d.banner,isActive:true,isDefault:true,isSystem:true,version:1,createdAt:stamp,updatedAt:stamp,
}))
export function mergeClassicRefresh(templates:DocumentTemplate[]) {
  const ids=new Set(templates.map(t=>t.id))
  return [...templates,...CLASSIC_REFRESH_TEMPLATES.filter(t=>!ids.has(t.id))]
}

export function splitClassicTable<T extends {serviceName:string;deliverables?:string[]}>(items:T[]) {
  const pages:T[][]=[]
  let units=0
  for(const item of items){
    if(pages.length===0)pages.push([])
    const weight=Math.max(1,Math.ceil(item.serviceName.length/52))+Math.ceil((item.deliverables||[]).join(' · ').length/75)+1
    if(pages[pages.length-1].length&&units+weight>(pages.length===1?21:39)){pages.push([]);units=0}
    pages[pages.length-1].push(item)
    units+=weight
  }
  return pages
}

const netgainProjectPlan = {id:'netgain-project-30-20-50',name:'Netgain Project · 30 / 20 / 50',points:[
  {label:'Advance to start',pct:30},{label:'Midway milestone',pct:20},{label:'Final handover',pct:50},
]}
export function withNetgainProjectPlan<T>(saved:T[]|null|undefined) {
  const plans=saved ?? []
  return plans.some(plan=>(plan as {id?:string})?.id===netgainProjectPlan.id) ? plans : [...plans,netgainProjectPlan]
}
