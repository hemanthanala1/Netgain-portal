const text = x => x instanceof Date ? x.toISOString().slice(0,10) : String(x??'').trim()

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
