const text = value => String(value ?? '').trim()
const normalize = value => text(value).toLowerCase().replace(/\s+/g, ' ')
const present = value => Number.isFinite(value)
const reach = type => /\breach\b|impressions|people reached/.test(type)

export function summarizeReportResults(rows) {
  const known=new Map()
  const groups=new Map()
  const contributing=rows.filter(r=>present(r.results))
  const scope=contributing.filter(r=>r.results!==0||text(r.resultType))
  for(const row of contributing){
    const campaign=text(row.campaign)||'Unspecified campaign'
    const g=groups.get(campaign)||{campaign,total:0,untyped:0,types:new Map()}
    const label=text(row.resultType),type=normalize(label)
    g.total+=row.results
    if(type){
      const old=g.types.get(type)||{label,value:0,nonUnique:reach(type)}
      old.value+=row.results
      g.types.set(type,old);known.set(type,label)
    }else g.untyped+=row.results
    groups.set(campaign,g)
  }
  const list=[...groups.values()].map(g=>({...g,types:[...g.types.values()]}))
  const missing=scope.some(r=>!text(r.resultType))
  const singleType=known.size===1&&(!missing)
  const onlyType=singleType?[...known.entries()][0]:null
  const oneCampaign=list.length===1&&known.size<=1
  const display=contributing.length>0&&(singleType||oneCampaign)
  // An unlabeled spend row may belong to another objective. Do not blend its cost.
  const comparable=!!onlyType&&!reach(onlyType[0])&&rows.every(r=>
    !(r.spend>0)|| (present(r.results)&&normalize(r.resultType)===onlyType[0]))
  return {display,label:onlyType?.[1]||'Reported results',comparable,missing,groups:list,
    hasResults:contributing.length>0, nonUnique:!!onlyType&&reach(onlyType[0])}
}
