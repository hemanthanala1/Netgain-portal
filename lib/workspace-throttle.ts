// Per-instance burst control. Never retain raw session tokens.
export function createBurstLimit() {
  const hits=new Map<string,number[]>()
  return (key:string,limit:number,time=Date.now())=>{
    if(hits.size>10000) {
      for(const [id,items] of hits) if(items[items.length-1]<=time-1000) hits.delete(id)
      if(hits.size>10000 && !hits.has(key)) return false
    }
    const recent=(hits.get(key)||[]).filter(v=>v>time-1000)
    if(recent.length>=limit) return false
    recent.push(time)
    hits.set(key,recent)
    return true
  }
}
