import { day, number } from './import-values.mjs'
const text = value => String(value ?? '').trim()

export function recoverLegacyResultTypes(doc) {
  const types=new Map()
  const headers=doc.headers||[], map=doc.map||{}
  const typeCol=headers.findIndex(h=>/^result (type|indicator)$/i.test(text(h)))
  if(typeCol<0||!Array.isArray(doc.rawRows)||!Number.isInteger(map.results))return types
  const keys=['campaign','adset','ad','age','gender'].filter(k=>Number.isInteger(map[k]))
  const measures=['results','spend','impr','reach','clicksLink'].filter(k=>Number.isInteger(map[k]))
  if(!keys.includes('campaign')||measures.length<2)return types
  let i=0
  for(const raw of doc.rawRows){
    const get=k=>raw[map[k]]
    if(doc.dim?.campaign&&!['campaign','adset','ad'].some(k=>text(get(k))))continue
    if(/^(grand )?total\b/i.test(text(get('campaign'))))continue
    const row=doc.rows?.[i]
    // This is only the saved raw-row prefix, not a license to infer the rest.
    if(!row||keys.some(k=>text(get(k))!==text(row[k]))||measures.some(k=>number(get(k))!==(row[k]??null))
      || (Number.isInteger(map.date)&&day(get('date'))!==text(row.date)))break
    const type=text(raw[typeCol])
    if(type&&!/^(-+|n\/?a|none|undefined|null)$/i.test(type))types.set(i,type)
    i++
  }
  return types
}
