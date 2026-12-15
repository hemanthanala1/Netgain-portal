import type { DocumentEdition } from './document-edition'
export type QuotationSource = { id:string; ref:string; client:string; projectId:string }
export type QuotationHistory = { date:string; action:string; canDownload?:boolean; sourceQuotation?:QuotationSource; edition?:DocumentEdition }
export function quotationFromHistory(history:unknown):QuotationSource|undefined {
  if(!Array.isArray(history)) return
  const source=history.find(item=>item?.sourceQuotation)?.sourceQuotation
  if(source && ['id','ref','client','projectId'].every(key=>typeof source[key]==='string') && source.id && source.ref && source.client) {
    return {id:source.id,ref:source.ref,client:source.client,projectId:source.projectId}
  }
}
export function quoteMatchesInvoice(source:QuotationSource, invoice:{client:string;projectId?:string}) {
  return invoice.client.trim().toLowerCase()===source.client.trim().toLowerCase()
    && (invoice.projectId||'')===source.projectId
}
