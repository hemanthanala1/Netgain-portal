import {kpis,allocation} from './model.mjs'

// The compact meeting brief uses PDF base fonts. Longer or multilingual reports
// go through the HTML renderer to preserve the complete text and script shaping.
export function brief(d){
  const tidy=v=>String(v??'').replace(/[–—]/g,'-').replace(/[“”]/g,'"').replace(/[’‘]/g,"'").replace(/·/g,'/').replace(/\s+/g,' ').trim()
  const source=tidy(JSON.stringify([d.client,d.insights,d.strategy,d.comparison,d.currency]))
  if(/[^\x20-\x7e]/.test(source)||d.client.length>40||d.strategy?.length>1000)return null
  const ink='0.065 0.17 0.16',mint='0.01 0.46 0.35',muted='0.29 0.39 0.38',line='0.85 0.90 0.88',shade='0.94 0.97 0.96',white='1 1 1',blue='0.29 0.41 0.78'
  const streams=[]
  let ops=[],fits=true
  const y=n=>842-n
  const rect=(x,t,w,h,c)=>ops.push(c+' rg '+x+' '+y(t+h)+' '+w+' '+h+' re f')
  function txt(x,t,s,size=10,color=ink,bold=false){
    const content=tidy(s).replace(/[()\\]/g,'\\$&')
    ops.push('BT /F'+(bold?2:1)+' '+size+' Tf '+color+' rg '+x+' '+y(t)+' Td ('+content+') Tj ET')
  }
  function paragraph(t,text,width=88,x=43,size=10,color=muted){
    let row=''
    for(const word of tidy(text).split(' ')){
      if(word.length>width)fits=false
      if(row.length+word.length+1>width){txt(x,t,row,size,color);t+=size+4;row=''}
      row+=(row?' ':'')+word
    }
    txt(x,t,row,size,color)
    return t+size+4
  }
  function start(n,title){
    ops=[]
    rect(0,0,595,5,mint);rect(41,32,24,24,ink);txt(48,49,'N',14,white,true)
    txt(74,49,'NETGAIN   /   STUDIO',10,ink,true)
    txt(395,49,d.from+'   -   '+d.to,10,muted)
    rect(41,69,513,1,line)
    txt(41,107,title,Math.min(25,720/title.length),ink,true)
    rect(41,789,513,1,line)
    txt(41,809,'PERFORMANCE SHOWCASE     /     '+d.client,8,muted,true)
    txt(523,809,'0'+n+' / 02',9,mint,true)
  }
  const f=v=>Number.isFinite(v)?v.toLocaleString('en-US',{maximumFractionDigits:2}):'-'
  start(1,d.client)
  txt(41,128,'Advertising performance    /    '+d.sources.length+' original files    /    '+(d.currency||'Multiple or unspecified currencies'),11,muted)
  const stats=kpis(d).slice(0,4)
  stats.forEach(({name,current},i)=>{
    const x=41+i*130
    rect(x,151,122,70,i?shade:ink)
    txt(x+11,173,name,10,i?muted:white)
    txt(x+11,201,f(current),Math.min(19,165/f(current).length),i?ink:white,true)
  })
  const days=d.trend.filter(r=>Number.isFinite(r.spend))
  if(days.length>=2&&d.currency){
    txt(41,254,'Daily spend  /  '+d.currency,13,ink,true)
    const max=Math.max(1,...days.map(r=>r.spend)),step=462/(days.length-1)
    for(let i=0;i<=2;i++){
      const t=388-i*50
      rect(86,t,467,.6,line);txt(41,t+3,f(Math.round(i*max/2)),8,muted)
    }
    const coords=days.map((r,i)=>[88+i*step,388-r.spend*100/max])
    ops.push(mint+' RG 2.2 w '+coords.map(([x,t],i)=>x+' '+y(t)+(i?' l':' m')).join(' ')+' S')
    coords.forEach(([x,t],i)=>{
      if(i!==days.length-1&&i%Math.ceil(days.length/8))return
      rect(x-2,t-2,4,4,mint)
      if(days.length<=8)txt(x-13,t-10,f(days[i].spend),8,ink,true)
      txt(x-12,405,days[i].name.slice(5),8,muted)
    })
    txt(41,427,'Available daily detail only. Totals use the most reliable source for each platform.',9,muted)
  }else paragraph(270,'Daily spend detail is unavailable for this selection. See the workbook for period totals.')
  let t=461
  txt(41,t,'Platform comparison',13,ink,true)
  const x=[51,167,250,338,423,496]
  rect(41,t+14,513,25,ink)
  ;['Platform','Spend','Impressions','Clicks','Leads','Conv.'].forEach((v,i)=>txt(x[i],t+30,v,9,white,true))
  t+=39
  d.comparison.forEach(p=>{
    rect(41,t,513,29,shade)
    ;[p.name,f(p.spend),f(p.impressions),f(p.clicks)+(p.basis==='linkClicks'?' link':p.basis==='outboundClicks'?' out':p.basis==='allClicks'?' all':''),f(p.leads),f(p.conversions)].forEach((v,i)=>txt(x[i],t+18,v,9,ink,!i))
    t+=30
  })
  txt(41,t+18,'A dash means unavailable. Platform click and conversion definitions may differ.',9,muted)
  t+=50
  const split=allocation(d)
  if(split.length===2&&d.comparison.length===2){
    const pct=split[0].spend/d.totals.spend
    rect(41,t,513,9,blue);rect(41,t,513*pct,9,mint)
    txt(41,t+26,split[0].name+'   '+(100*pct).toFixed(1)+'% of spend',10,mint,true)
    txt(380,t+26,split[1].name+'   '+(100-100*pct).toFixed(1)+'% of spend',10,blue,true)
    t+=60
  }
  if(t<710){
    txt(41,t,'What stands out',13,ink,true)
    t+=24
    for(const i of d.insights.slice(0,2)){
      if(t>744)break
      t=paragraph(t,i.title+'   /   '+i.evidence,90)+6
    }
  }
  streams.push(ops.join('\n'))
  start(2,'Decisions for the next period')
  txt(41,131,'Review the evidence before committing budget. Suggested tests are hypotheses.',10,muted)
  t=166
  for(const i of d.insights.slice(0,4)){
    if(t>435)break
    if(i.title.length>61)fits=false
    txt(41,t,i.title,12,ink,true)
    txt(462,t,i.priority+' priority',9,mint,true)
    t=paragraph(t+18,i.evidence+' '+i.impact,98,41,9.5)
    t=paragraph(t+1,i.action+' '+i.experiment,98,41,9.5,ink)
    t=paragraph(t+1,'Measure   /   '+i.measure,98,41,9,mint)
    rect(41,t,513,.7,line);t+=22
  }
  txt(41,t+10,'Next period strategy',14,ink,true)
  t+=36
  for(const p of (d.strategy||'No approved plan for this period.').split('\n').filter(Boolean)){
    rect(41,t-6,4,4,mint)
    t=paragraph(t,p,100,54,9.5)+6
  }
  if(!fits||t>785)return null
  streams.push(ops.join('\n'))
  const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Count 2 /Kids [5 0 R 7 0 R] >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>']
  streams.forEach((s,i)=>objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents '+(6+i*2)+' 0 R >>','<< /Length '+s.length+' >>\nstream\n'+s+'\nendstream'))
  let pdf='%PDF-1.4\n',table='xref\n0 '+(objects.length+1)+'\n0000000000 65535 f \n'
  objects.forEach((obj,i)=>{table+=String(pdf.length).padStart(10,'0')+' 00000 n \n';pdf+=(i+1)+' 0 obj\n'+obj+'\nendobj\n'})
  return Buffer.from(pdf+table+'trailer\n<< /Root 1 0 R /Size '+(objects.length+1)+' >>\nstartxref\n'+pdf.length+'\n%%EOF\n')
}
