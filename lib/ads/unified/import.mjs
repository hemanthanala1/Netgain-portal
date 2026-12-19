import {fields,detect,detectHeaders,identify,platforms,networks,required,rowPlatform,norm} from './fields.mjs'
import {createHash} from 'node:crypto'

export const fingerprint = bytes => createHash('sha256').update(bytes).digest('hex')
const text = x => x instanceof Date ? x.toISOString().slice(0,10) : String(x??'').trim()
function delimited(bytes){
  const codec = bytes[0]===255||bytes[1]===0 ? 'utf-16le' : bytes[0]===254||bytes[0]===0 ? 'utf-16be' : 'utf-8'
  let s
  try{s=new TextDecoder(codec,{fatal:true}).decode(bytes)}catch{s=new TextDecoder('windows-1252').decode(bytes)}
  const lines=s.split(/\r?\n/,40)
  const score=d=>Math.max(...lines.map(l=>l.replace(/"[^"]*"/g,'').split(d).length))
  const delim=['\t',';','|',','].sort((a,b)=>score(b)-score(a))[0]
  const rows=[]
  let cell='',row=[],quoted=false
  for(let i=0;i<s.length;i++){
    const c=s[i]
    if(c==='"' && (quoted||!cell.trim())){
      if(quoted && s[i+1]==='"'){cell+='"';i++}else quoted=!quoted
    }else if(!quoted && (c===delim||c==='\n'||c==='\r')){
      row.push(cell);cell=''
      if(c!==delim){
        if(c==='\r'&&s[i+1]==='\n') i++
        rows.push(row);row=[]
        if(rows.length>50000)throw Error('Split exports over 50,000 rows.')
      }
    }else cell+=c
  }
  if(quoted)throw Error('Unclosed quote in delimited file.')
  if(cell||row.length)rows.push([...row,cell])
  return rows
}
export function number(raw,decimal){
  if(typeof raw==='number') return Number.isFinite(raw)?raw:null
  let s=text(raw)
  if(!s||/^[<>≤≥]/.test(s))return null
  s=s.replace(/^\((.+)\)$/,'-$1').replace(/[$€₹£¥%\s’']/g,'').replace(/^(INR|USD|GBP|EUR|AUD|AED)|(?:INR|USD|GBP|EUR|AUD|AED)$/ig,'')
  if(!/^[+-]?(?:[\d,.]+)(?:e[+-]?\d+)?$/i.test(s))return null
  if(s.includes(',')&&s.includes('.') ? s.lastIndexOf(',')>s.lastIndexOf('.') : decimal===',' || /,\d{1,2}$/.test(s)){
    s=s.replaceAll('.','').replace(',','.')
  }else s=s.replaceAll(',','')
  return Number.isFinite(+s)?+s:null
}
export function day(v,order){
  if(!v)return ''
  if(v instanceof Date)return text(v)
  if(typeof v==='number'&&v>25000&&v<90000)return new Date((Math.floor(v)-25569)*86400000).toISOString().slice(0,10)
  let s=text(v),a=s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ].*)?$/)
  const b=s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/)
  if(b){
    if(!order && +b[1]<=12 && +b[2]<=12 && b[1]!==b[2])return ''
    const md=+b[2]>12||(+b[1]<=12&&order==='mdy')
    a=['',b[3].length===2?'20'+b[3]:b[3],b[md?1:2],b[md?2:1]]
  }
  if(a){
    s=a[1]+'-'+a[2].padStart(2,'0')+'-'+a[3].padStart(2,'0')
    return !isNaN(Date.parse(s))&&new Date(s).toISOString().startsWith(s)?s:''
  }
  return /[a-z]{3}/i.test(s)&&/\d{4}/.test(s)&&!isNaN(Date.parse(s+' UTC'))?new Date(s+' UTC').toISOString().slice(0,10):''
}
export function readSheets(buffer,name,XLSX,original=false){
  if(!/\.(xls|xlsx|xlsm)$/i.test(name))return [['Export',delimited(buffer)]]
  // Reject oversized expansion before SheetJS allocates worksheet cells.
  if(buffer[0]===80 && buffer[1]===75){
    const end=buffer.lastIndexOf(Buffer.from('504b0506','hex'))
    if(end<0 || end+22>buffer.length)throw Error('Incomplete spreadsheet archive.')
    let pos=buffer.readUInt32LE(end+16),total=0
    for(let i=0;i<buffer.readUInt16LE(end+10);i++){
      if(pos+46>buffer.length||buffer.readUInt32LE(pos)!==0x02014b50)throw Error('Invalid Excel archive.')
      total+=buffer.readUInt32LE(pos+24)
      if(total>60000000||i>1500)throw Error('Workbook too large after expansion.')
      pos+=46+buffer.readUInt16LE(pos+28)+buffer.readUInt16LE(pos+30)+buffer.readUInt16LE(pos+32)
    }
  }
  const wb=XLSX.read(buffer,{type:'buffer',cellDates:true,cellNF:true,cellFormula:false,bookVBA:false,cellHTML:false,cellText:false,dense:true})
  let cells=0
  return wb.SheetNames.map(name=>{
    const sheet=wb.Sheets[name]
    if(!sheet?.['!ref']||sheet['!type']==='macro')return [name,[]]
    const {s,e}=XLSX.utils.decode_range(sheet['!ref'])
    cells+=(e.r+1)*(e.c+1)
    if(cells>2500000||e.c>511||e.r>50000)throw Error('Split large worksheets before importing.')
    const rows=XLSX.utils.sheet_to_json(sheet,{header:1,range:0,raw:true,defval:''})
    // Excel stores a percentage as a fraction. Keep decimal ratios (e.g. ROAS) untouched.
    if(original)return [name,rows]
    const matrix=sheet['!data']||sheet
    for(let r=0;r<rows.length;r++)for(let c=0;c<rows[r].length;c++){
      const cell=matrix[r]?.[s.c+c]
      if(cell?.t==='n'&&cell.z?.includes('%'))rows[r][c]=Number((cell.v*100).toFixed(9))+'%'
    }
    return [name,rows]
  })
}
const dated=/^(\d{4}-\d\d-\d\d)[ _]+(.+)/
const reportType=ids=>['domain','clickType','term','keyword','audience','jobTitle','industry','placement','device','country','event','adId','ad','creative','group','campaign'].find(k=>ids.includes(k))||'account'
const knownEvents=/^(page viewed|contents viewed|items added|checkout started|order created|lead created|registration completed|appointment scheduled|subscription created|trial started|app installed|app opened|custom conversion|custom event|attributed conversion)\b/
function inferCurrency(headers){
  const m=headers.match(/\b(INR|USD|EUR|GBP|AED|AUD|CAD|SGD|JPY)\b|[₹€£]/i)
  return m?({'₹':'INR','€':'EUR','£':'GBP'}[m[0]]||m[0].toUpperCase()):''
}
export function ingest(buffer,name,opts={},XLSX){
  if(!buffer.length||buffer.length>50*1024*1024||!/\.(csv|tsv|txt|xls|xlsm|xlsx)$/i.test(name))throw Error('Choose a non-empty spreadsheet or delimited export up to 50 MB.')
  const rows=[],sheets=[],warnings=new Set(),missing=new Set()
  const tables=readSheets(buffer,name,XLSX)
  const hasRaw=tables.some(([n])=>/^raw data$/i.test(n.trim()))&&tables.some(([n])=>/^executive summary$/i.test(n.trim()))
  const rawWorkbook=tables.some(([n])=>/^(meta data|click data)$/i.test(n))
  for(const [sheet,table] of tables){
    if(hasRaw&&!/^raw data$/i.test(sheet.trim()))continue
    if(rawWorkbook && /^(dashboard|daily|meta|search|market|ad copy)$/i.test(sheet)){
      warnings.add(sheet+' is a presentation sheet. Its original cells remain in the source file.');continue
    }
    const chosen=opts.platform&&opts.platform!=='auto'?opts.platform:null
    let header=-1,best=0
    for(let i=0;i<Math.min(table.length,50);i++){
      const hits=new Set(table[i].map(x=>identify(text(x).replace(dated,'$2'),chosen)).filter(Boolean))
      if(hits.size>best){best=hits.size;header=i}
    }
    if(header<0){if(tables.length===1)throw Error('No header found. Include Campaign, Spend and a performance metric.');warnings.add(sheet+' has no recognizable header. Retained in the original.');continue}
    const intro=table.slice(0,header).flat().map(text).filter(Boolean).join(' ')
    const fullDates=intro.replace(/\b(\d{1,2})\s*[-–—]\s*(\d{1,2})\s+([a-z]{3,9}\s+\d{4})/ig,'$1 $3 - $2 $3')
      .replace(/\b([a-z]{3,9})\s+(\d{1,2})\s*[-–—]\s*(\d{1,2}),?\s+(\d{4})/ig,'$2 $1 $4 - $3 $1 $4')
    const range=fullDates.match(/(?:[A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4}|\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4}|\d{4}-\d\d-\d\d)/g)||[]
    let parent=''
    const headers=table[header].map((v,i)=>{
      const h=text(v),above=text(table[header-1]?.[i])
      if(above)parent=day(above,opts.order)
      return parent&&identify(h)&&fields[identify(h)]?.type==='metric'?parent+'_'+h:h
    })
    const signal=detectHeaders(headers.map(h=>h.replace(dated,'$2')))||detect(sheet+' '+intro.slice(0,140))
    const platformIndex=headers.findIndex(h=>/^(ad platform|advertising platform|platform|source platform)$/i.test(h))
    const declared=platformIndex<0?[]:[...new Set(table.slice(header+1).map(line=>rowPlatform(line[platformIndex])).filter(Boolean))]
    const other=declared.find(x=>x!==chosen)||signal
    if(chosen&&other&&chosen!==other)throw Error('Selected '+platforms[chosen][0]+' but '+sheet+' matches '+platforms[other][0]+'. Check the platform or choose another file.')
    const useRows=!!declared.length&&!chosen
    const platform=chosen||(declared.length===1?declared[0]:null)||signal||detect(name)
    const cols=headers.map((h,i)=>{
      const m=h.match(dated),label=m?.[2]||h,id=identify(label,platform)
      const sample=table.slice(header+1,header+10).map(r=>r[i]).find(x=>text(x))
      const inferred=knownEvents.test(norm(label))?'event':number(sample)!=null?'numeric':day(sample)?'date':'text'
      return {i,h:h||'Column '+(i+1),id:id||'extra'+i,date:m?.[1],...(!id&&h?{inferred}:{})}
    })
    const ids=cols.map(c=>c.id),dates=[...new Set(cols.map(c=>c.date).filter(Boolean))]
    const type=reportType(ids)
    const supplemental=['domain','audience','clickType','term','industry','jobTitle','event'].includes(type)||dates.length>0
    const absent=required.filter(k=>!ids.includes(k)).map(k=>fields[k].label)
    if(!ids.some(k=>['impressions','reach','clicks','linkClicks','results','leads','conversions','purchases','views','videoViews','orders','engagements','delivered','allClicks','outboundClicks'].includes(k)))absent.push('Impressions, clicks or results')
    if(!supplemental&&absent.length&&(tables.length===1||ids.includes('campaign')||ids.includes('spend')))throw Error(sheet+' is missing required columns: '+absent.join(', ')+'.')
    if(!ids.some(k=>fields[k]?.type==='metric')&&!cols.some(c=>c.inferred==='event')){warnings.add(sheet+' contains no known measures. See original file.');continue}
    const extras=cols.filter(c=>c.inferred)
    if(extras.length)warnings.add(sheet+': '+extras.length+' unverified columns preserved without aggregation.')
    const currency=opts.currency||inferCurrency(headers.join(' ')+' '+intro)||inferCurrency(table.slice(header+1,header+8).map(line=>line[ids.indexOf('spend')]).join(' '))
    const start=opts.start||day(range[0]),end=opts.end||day(range[1])||start
    const meta={sheet,platform,type,cols,header:header+1,intro:intro.slice(0,1500)}
    const index=sheets.push(meta)-1
    const base=cols.filter(c=>!c.date)
    const buckets=dates.length?dates.map(date=>[date,cols.filter(c=>c.date===date)]):[['',[]]]
    const decimals=new Set(cols.filter(c=>table.slice(header+1,header+60).some(r=>typeof r[c.i]==='string'&&/,\d{1,2}%?$/.test(r[c.i]))).map(c=>c.id))
    for(let r=header+1;r<table.length;r++){
      const line=table[r]
      if(!line.some(x=>text(x)))continue
      const first=text(line.find(x=>text(x)))
      const repeated=cols.filter(c=>c.h&&c.h===text(line[c.i])).length>1
      if(repeated)continue
      const provider=useRows?rowPlatform(line[platformIndex]):platform
      const read=(cols,out)=>{
        for(const source of cols){
          const c=useRows?{...source,id:identify(source.h,provider)||source.id}:source
          const value=line[c.i]
          if(value==null||text(value)==='')continue
          const f=fields[c.id]
          const col=Object.hasOwn(out,c.id)?'extra'+c.i:c.id
          if(!f||f.type==='dimension'){out[col]=['date','start','end'].includes(c.id)?day(value,opts.order)||text(value):text(value);continue}
          const n=number(value,decimals.has(c.id)?',':'.')
          if(n!==null)out[col]=n
          else if(!/^(-+|n\/?a|n\.a\.|null)$/i.test(text(value)))out[col]=text(value)
        }
      }
      const common={}
      read(base,common)
      if(!Object.keys(common).length&&!dates.length)continue
      const total=/^(grand total|total|subtotal|summary)(?:\s*[:：]|\s*$)/i.test(common.campaign||first)||
        (ids.includes('campaign')&&!common.campaign&&!common.campaignId&&!common.ad&&!common.group&&!common.date&&!!(common.spend!=null||common.impressions!=null))
      for(const [stamp,list] of buckets){
        const data={}
        read(list,data)
        if(list.length&&!Object.keys(data).length)continue
        const m={...common,...data}
        if(list.length)for(const k of Object.keys(common)){
          if(fields[k]?.type!=='metric')continue
          // A period subtotal next to daily columns cannot be repeated as daily data.
          if(!Object.hasOwn(data,k))delete m[k]
          if(stamp===dates[0])m['extra'+base.find(c=>c.id===k).i]=common[k]
        }
        if(!Object.keys(m).some(k=>fields[k]?.type==='metric'||cols.some(c=>c.id===k&&c.inferred==='event'))){
          if(!total&&!supplemental&&m.campaign)throw Error(sheet+' row '+(r+1)+': missing Spend and performance data.')
          continue
        }
        if(!Object.hasOwn(platforms,provider))missing.add('platform')
        if(networks[provider]?.provisional)warnings.add('Provisional mappings. Verify the '+platforms[provider][0]+' export before publication.')
        if(!total&&!supplemental){
          if(!m.campaign)throw Error(sheet+' row '+(r+1)+': missing Campaign.')
          if(!Number.isFinite(m.spend))throw Error(sheet+' row '+(r+1)+': missing or invalid Spend.')
          for(const k of ['reach','impressions','linkClicks','clicks','leads','results','conversions','purchases']){
            if(m[k]!=null&&!Number.isFinite(m[k]))throw Error(sheet+' row '+(r+1)+': invalid '+fields[k].label+'.')
          }
        }
        const daily=stamp||day(m.date,opts.order)
        if(m.date&&!daily && !total)missing.add('order')
        const from=daily||day(m.start,opts.order)||start
        const to=daily||day(m.end,opts.order)||end||from
        if(!total&&(!from||!to||!day(from)||!day(to)||from>to))missing.add('period')
        if(!total&&[m.start,m.end].some(x=>x&&!day(x,opts.order)))missing.add('order')
        const unit=(opts.currency||inferCurrency(m.currency||'')||m.currency||currency||inferCurrency(text(line[ids.indexOf('spend')]))).toUpperCase()
        if(!total&&(!unit||!/^[A-Z]{3}$/.test(unit))&&Object.keys(m).some(k=>fields[k]?.unit==='currency'))missing.add('currency')
        const account=opts.account||m.accountId||m.account||'Default'
        const timezone=opts.timezone||m.timezone||'Unspecified'
        rows.push({sheet:index,line:r+1,from,to,platform:provider,account,timezone,currency:unit||'N/A',type,total,m})
        if(rows.length>50000)throw Error('Split this file into fewer than 50,000 normalized records.')
      }
    }
  }
  if(!rows.some(r=>!r.total))throw Error('No detail rows found. Export the underlying data with headers.')
  for(const p of new Set(rows.map(r=>r.platform))){
    const names=new Set(rows.filter(r=>r.platform===p&&r.account!=='Default').map(r=>r.account))
    if(names.size===1)for(const r of rows)if(r.platform===p&&r.total&&r.account==='Default')r.account=[...names][0]
  }
  if(rows.some(r=>r.account==='Default'&&!r.total))warnings.add('Account absent. Set an account if this client has more than one on this platform.')
  for(const [i,s] of sheets.entries()){
    const ps=[...new Set(rows.filter(r=>r.sheet===i).map(r=>r.platform))]
    if(ps.length>1)s.platform='mixed'
    else if(ps.length)s.platform=ps[0]
  }
  if(rows.some(r=>r.total))warnings.add('Summary rows retained separately from detail rows.')
  const platformsUsed=[...new Set(rows.map(r=>r.platform))]
  return {version:2,rows,sheets,missing:[...missing],warnings:[...warnings],fingerprint:fingerprint(buffer),
    platform:platformsUsed.length>1?'mixed':platformsUsed[0],name,from:rows.map(r=>r.from).sort()[0],to:rows.map(r=>r.to).sort().at(-1)}
}
