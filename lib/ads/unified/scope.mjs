import {createHash} from 'node:crypto'

export function visible(record,clientId,client){
  return !!record&&record.status==='active'&&record.client_id===clientId&&(!client||record.published_to_client===true)
}
export function scope(d,q,documents){
  const filters={campaign:q.campaign||'',platform:q.platform||'',account:q.account||'',currency:q.currency||'',from:d.from,to:d.to}
  const ids=d.sources.map(s=>s.id).sort()
  const key=createHash('sha256').update(JSON.stringify([filters,ids])).digest('hex')
  const full=new Map(documents.map(s=>[s.id,s.rows.length]))
  const subset=new Map()
  for(const r of d.raw)subset.set(r.source,(subset.get(r.source)||0)+1)
  for(const s of d.sources)s.rawAllowed=full.get(s.id)===subset.get(s.id)
  return {key,ids,filters,complete:!!ids.length&&d.sources.every(s=>s.rawAllowed)}
}
