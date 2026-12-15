type Kind = 'SOW' | 'Agreement'
export type NarrativeItem = { serviceName:string; quantity?:number; deliverables?:string[] }
export type DraftSource = { id:string; docId:string; client?:string; projectId?:string; quotationRef?:string }

const clean = (value:unknown) => typeof value === 'string' ? value.replace(/\*\*/g,'').trim() : ''
const textLines = (v:unknown) => clean(v).split('\n').map(line=>line.trim()).filter(Boolean)
const compare = (value?:string) => String(value||'').trim().toLowerCase()
export function compatibleDocumentSources(quote:DraftSource, sow:DraftSource) {
  const qClient=compare(quote.client), sClient=compare(sow.client)
  if(!qClient||!sClient||qClient!==sClient) return false
  if(quote.projectId&&sow.projectId&&quote.projectId!==sow.projectId) return false
  return !sow.quotationRef||sow.quotationRef===quote.docId
}

export function chooseDocumentPair(quote:DraftSource|undefined,sow:DraftSource|undefined) {
  if(quote&&sow&&!compatibleDocumentSources(quote,sow)) return {quotationRef:'',sowRef:sow.docId}
  return {quotationRef:quote?.docId||'',sowRef:sow?.docId||''}
}

export function guideNarrativeSections(type:Kind,fields:Record<string,unknown>,items:NarrativeItem[]=[],terms?:string) {
  const entries:{title:string;lines:string[]}[]=[]
  const add=(title:string,value:unknown)=>{const lines=textLines(value);if(lines.length)entries.push({title,lines})}
  const listed=items.flatMap(item=>[clean(item.serviceName),...(item.deliverables??[]).map(d=>`• ${clean(d)}`)]).filter(Boolean)
  const cover=(value:unknown)=>[...new Set([...textLines(value),...listed])].join('\n')
  if(type==='SOW'){
    add('Objectives',fields.objectives)
    add('Deliverables',cover(fields.deliverables))
    add('Project milestones',fields.milestones)
    add('Exclusions',fields.exclusions)
    add('Revision policy',fields.revisions)
    add('Confidentiality',fields.confidentiality)
    add('Jurisdiction',fields.jurisdiction)

  }else{
    add('Scope of services',cover(fields.services))
    add('Payment obligations',fields.paymentTerms)
    add('Changes and revisions',fields.revisions)
    add('Confidentiality',fields.confidentiality)
    add('Intellectual property',fields.intellectualProperty)
    add('Liability',fields.liability)
    add('Termination',fields.cancellation)
    add('Dispute resolution',fields.disputeResolution)
    add('Governing law',fields.governingLaw)
  }
  // Old editor defaults duplicate commercial copy. Keep separately entered extra clauses.
  const specificPayment=type==='SOW'?clean(fields.payment):clean(fields.paymentTerms)
  const extra=textLines(terms).filter(line=>type==='SOW' ? !/^(one-time services:|monthly recurring services:|hosting, domain|all prices are)/i.test(line) : !specificPayment||!/^(one-time services:|monthly recurring services:)/i.test(line))
  add('Additional terms',extra.join('\n'))
  return entries
}

export function agreementNarrativeFields(form:{
  type?:string; services?:string; quotationRef?:string; sowRef?:string; duration?:string; effectiveDate?:string; endDate?:string;
  paymentTerms?:string; confidentiality?:string; liability?:string; revisions?:string; disputeResolution?:string; jurisdiction?:string;
  ip?:string; cancellation?:string; status?:string; published?:boolean;
}) {
  return {
    agreementType:form.type||'',services:form.services||'',quotationRef:form.quotationRef||'',sowRef:form.sowRef||'',
    duration:form.duration||'',effectiveDate:form.effectiveDate||'',endDate:form.endDate||'',paymentTerms:form.paymentTerms||'',
    confidentiality:form.confidentiality||'',liability:form.liability||'',revisions:form.revisions||'',
    disputeResolution:form.disputeResolution||'',governingLaw:form.jurisdiction||'',intellectualProperty:form.ip||'',
    cancellation:form.cancellation||'',status:form.status||'',isPublished:form.published===true,
  }
}
