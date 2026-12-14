export const EDITION_BUCKET = 'netgain-pdf-editions'
export const EDITION_TYPES:Record<string,string> = {
  Quotation:'quotations', Invoice:'invoices', SOW:'sows', Agreement:'agreements',
}
const editionPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
export const isEditionId=(v:unknown):v is string=>typeof v==='string'&&editionPattern.test(v)
export type DocumentEdition = { id:string; version:number; date:string }
type EditionHistory = {edition?:DocumentEdition; action?:string;date?:string}
export function recordEdition(history:unknown,id:string,date:string,version:number) {
  if(!isEditionId(id)||!Number.isSafeInteger(version)||version<1) throw new Error('Invalid PDF edition')
  const prior=Array.isArray(history)?history:[]
  return [...prior,{date,action:`Published PDF edition ${version}`,edition:{id,version,date}}]
}
export function findEdition(history:unknown,id:string) {
  if(!isEditionId(id)||!Array.isArray(history)) return undefined
  return history.find((h:EditionHistory)=>h?.edition?.id===id)?.edition as DocumentEdition|undefined
}
export function currentUnsignedEdition(doc:{
  published?:boolean;published_at?:string|null;status?:string;signed_at?:string|null;paid_at?:string|null;payment_date?:string|null;history?:unknown;
}) {
  if(!doc.published||!doc.published_at||doc.signed_at||doc.paid_at||doc.payment_date||['signed','approved','paid','completed'].includes(String(doc.status).toLowerCase())||!Array.isArray(doc.history)) return
  const latest=[...doc.history].reverse().find((h:EditionHistory)=>isEditionId(h?.edition?.id))?.edition as DocumentEdition|undefined
  // Only use an edition that belongs to this exact publication, never a preceding one.
  return latest && Date.parse(latest.date)===Date.parse(doc.published_at) ? latest : undefined
}
