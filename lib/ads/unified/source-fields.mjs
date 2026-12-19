import {fields, identify} from './fields.mjs'

const safeText = (v) => (v instanceof Date && Number.isFinite(v.getTime()) ? v.toISOString() : String(v ?? '')).slice(0, 500)
const int = (v, fallback) => v == null || v === '' ? fallback : /^\d{1,7}$/.test(String(v)) ? Number(v) : -1

// Return a catalog and one column of literal values. Do not sum unknown fields,
// assume a blank is zero, or merge columns that happen to have the same heading.
export function sourceFields(tables, doc, query={}) {
  const options = tables.filter(([,rows])=>rows.some(row=>row.some(cell=>String(cell??'').trim()!=='')))
  if (!options.length) return null
  const preferred = doc.sheets[int(query.sheet, -1)]?.sheet
  const pick = int(query.fieldSheet, preferred ? options.findIndex(([name])=>name===preferred) : 0)
  const index = query.fieldSheet == null && pick < 0 ? 0 : pick
  if (!options[index]) return null
  const [name,rows]=options[index]
  const meta=doc.sheets.find(s=>s.sheet===name)
  // Supplemental/presentation sheets may not have a reporting header.
  const first=rows.findIndex(row=>row.some(cell=>String(cell??'').trim()!==''))
  const header=meta?.header ? meta.header-1 : first
  const data=rows.slice(header+1)
  const width=rows.slice(header).reduce((max,row)=>Math.max(max,row.length),0)
  const seen=new Set()
  const columns=Array.from({length:width},(_,i)=>{
    const recorded=meta?.cols.find(c=>c.i===i)
    const title=safeText(recorded?.h||rows[header]?.[i]||'Column '+(i+1)).trim()||'Column '+(i+1)
    const id=recorded?.id || (meta ? identify(title,meta.platform) : '')
    const f=fields[id]
    const identity=String(recorded?.date||'')+':'+id
    const duplicate=!!f&&seen.has(identity)
    if(f)seen.add(identity)
    return {i,title,label:f?.label||null,kind:duplicate?'Duplicate column':!f?'Original only':f.type==='dimension'?'Dimension':'Metric'}
  })
  const column=int(query.column,0)
  const requestedPage=int(query.page,0)
  if (!columns[column] || requestedPage < 0) return null
  const pageSize=25
  const page=Math.max(0,Math.min(requestedPage,Math.ceil(data.length/pageSize)-1))
  return {
    sheets:options.map(([label],i)=>({i,label:safeText(label)})),sheet:index,columns,column,page,pageSize,total:data.length,
    rows:data.slice(page*pageSize,(page+1)*pageSize).map((row,i)=>({line:header+2+page*pageSize+i,value:safeText(row[column])})),
  }
}
