import {crc32,deflateRawSync} from 'node:zlib'
import {unique} from './analytics.mjs'
import {ratios,fields} from './fields.mjs'
import {available,detail,glossary,sourceRows,label,keysOf,periods} from './model.mjs'
import {overview,esc} from './view.mjs'

// Store filenames as UTF-8. Deflate only the generated XML and keep source bytes intact.
export function archive(files,compress=false){
  let offset=0
  const content=[],directory=[]
  files.forEach(([path,data])=>{
    const name=Buffer.from(path),bytes=Buffer.from(data)
    const payload=compress?deflateRawSync(bytes,{level:4}):bytes
    const local=Buffer.alloc(30),central=Buffer.alloc(46)
    local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt16LE(2048,6)
    local.writeUInt16LE(compress?8:0,8);local.writeUInt16LE(33,12)
    local.writeUInt32LE(crc32(bytes),14);local.writeUInt32LE(payload.length,18);local.writeUInt32LE(bytes.length,22)
    local.writeUInt16LE(name.length,26)
    central.writeUInt32LE(0x02014b50);central.writeUInt16LE(20,4);local.copy(central,6,4)
    central.writeUInt32LE(offset,42)
    content.push(local,name,payload);directory.push(central,name)
    offset+=local.length+name.length+payload.length
  })
  const end=Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50);end.writeUInt16LE(files.length,8);end.writeUInt16LE(files.length,10)
  end.writeUInt32LE(directory.reduce((n,b)=>n+b.length,0),12);end.writeUInt32LE(offset,16)
  return Buffer.concat([...content,...directory,end])
}
const xml=x=>esc(x).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'')
const col=n=>n<26?String.fromCharCode(65+n):col(Math.floor(n/26)-1)+col(n%26)
const ns='http://schemas.openxmlformats.org/'
const R=ns+'officeDocument/2006/relationships',main=ns+'spreadsheetml/2006/main',drawing=ns+'drawingml/2006/'
const rels=list=>'<Relationships xmlns="'+ns+'package/2006/relationships">'+list.map(([kind,target],i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+R+'/'+kind+'" Target="'+target+'"/>').join('')+'</Relationships>'
const styles='<styleSheet xmlns="'+main+'"><fonts count="3">'+[11,16,11].map((size,i)=>'<font><name val="Calibri"/><sz val="'+size+'"/><color rgb="'+(i?'FFFFFFFF':'FF15312C')+'"/>'+(i?'<b/>':'')+'</font>').join('')+'</fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'+['FF0E342E','FF08795B'].map(c=>'<fill><patternFill patternType="solid"><fgColor rgb="'+c+'"/><bgColor indexed="64"/></patternFill></fill>').join('')+'</fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4">'+[0,1,2,3].map(i=>'<xf xfId="0" fontId="'+(i===3?0:i)+'" fillId="'+(i===1?2:i===2?3:0)+'" borderId="0" numFmtId="'+(i===3?4:0)+'" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>').join('')+'</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'
function sheet(title,rows,caption,chart,formula){
  const cols=keysOf(rows)
  if(cols.length>16384||rows.length>1048572)throw Error('Narrow the period to fit Excel.')
  const last=col(Math.max(2,cols.length-1)),end=rows.length+3
  const widths=cols.map((k,i)=>Math.max(i?16:28,Math.min(65,Math.max(label(k).length,...rows.slice(0,200).map(r=>String(r[k]??'').length))+3)))
  const cell=(addr,v,style=0,f='')=>{
    if(v==null)return ''
    if(Number.isFinite(v))return '<c r="'+addr+'" s="'+(Number.isInteger(v)&&!f?0:3)+'">'+(f?'<f>'+xml(f)+'</f>':'')+'<v>'+v+'</v></c>'
    return '<c r="'+addr+'" s="'+style+'" t="inlineStr"><is><t xml:space="preserve">'+xml(String(v).slice(0,32767))+'</t></is></c>'
  }
  const lines=rows.map((r,i)=>{
    const row=i+4
    const height=Math.min(400,Math.max(26,...cols.map((k,j)=>Math.ceil(String(r[k]??'').length/(widths[j]*.86))*16+8)))
    return '<row r="'+row+'" ht="'+height+'" customHeight="1">'+cols.map((k,j)=>{
      let f=''
      if(formula&&ratios[k]){
        const [a,b,m]=ratios[k]
        if(r[b]>0&&Number.isFinite(r[a])&&Math.abs(r[a]*m/r[b]-r[k])<1e-7)f='IFERROR('+col(cols.indexOf(a))+row+'*'+m+'/'+col(cols.indexOf(b))+row+',"")'
      }
      if(k==='change'&&r.previous>0)f='IFERROR((B'+row+'/C'+row+'-1)*100,"")'
      return cell(col(j)+row,r[k],0,f)
    }).join('')+'</row>'
  })
  const key=cols.includes('spend')?'spend':cols.includes('impressions')?'impressions':null
  const letter=key&&col(cols.indexOf(key))
  return '<worksheet xmlns="'+main+'" xmlns:r="'+R+'"><sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane xSplit="1" ySplit="3" topLeftCell="B4" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><cols>'+widths.map((w,j)=>'<col min="'+(j+1)+'" max="'+(j+1)+'" width="'+w+'" customWidth="1"/>').join('')+'</cols><sheetData>'+
    '<row r="1" ht="34" customHeight="1">'+cell('A1','NETGAIN    /    '+title,1)+'</row><row r="2" ht="32" customHeight="1">'+cell('A2',caption)+'</row><row r="3" ht="36" customHeight="1">'+cols.map((k,i)=>cell(col(i)+'3',label(k)+(fields[k]?.unit==='percent'?' (%)':''),2)).join('')+'</row>'+lines.join('')+
    '</sheetData><autoFilter ref="A3:'+col(cols.length-1)+end+'"/><mergeCells count="2"><mergeCell ref="A1:'+last+'1"/><mergeCell ref="A2:'+last+'2"/></mergeCells>'+
    (key?'<conditionalFormatting sqref="'+letter+'4:'+letter+end+'"><cfRule type="dataBar" priority="1"><dataBar><cfvo type="min"/><cfvo type="max"/><color rgb="FF6BC8AF"/></dataBar></cfRule></conditionalFormatting>':'')+
    (chart?'<drawing r:id="rId1"/>':'')+'</worksheet>'
}
function barChart(items){
  const keys=keysOf(items),letter=col(keys.indexOf('spend'))
  const ref=(k,l,numeric)=>{
    const type=numeric?'num':'str',pts=items.map((r,i)=>r[k]==null?'':'<c:pt idx="'+i+'"><c:v>'+xml(r[k])+'</c:v></c:pt>').join('')
    return '<c:'+type+'Ref><c:f>\'Platform Comparison\'!$'+l+'$4:$'+l+'$'+(items.length+3)+'</c:f><c:'+type+'Cache><c:ptCount val="'+items.length+'"/>'+pts+'</c:'+type+'Cache></c:'+type+'Ref>'
  }
  return '<c:chartSpace xmlns:c="'+drawing+'chart" xmlns:a="'+drawing+'main"><c:chart><c:plotArea><c:layout/><c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:ser><c:idx val="0"/><c:order val="0"/><c:tx><c:v>Spend by platform</c:v></c:tx><c:spPr><a:solidFill><a:srgbClr val="0B906C"/></a:solidFill></c:spPr><c:cat>'+ref('name','A',false)+'</c:cat><c:val>'+ref('spend',letter,true)+'</c:val></c:ser><c:axId val="1"/><c:axId val="2"/></c:barChart><c:catAx><c:axId val="1"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:axPos val="b"/><c:crossAx val="2"/></c:catAx><c:valAx><c:axId val="2"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:axPos val="l"/><c:majorGridlines/><c:crossAx val="1"/></c:valAx></c:plotArea><c:legend><c:legendPos val="b"/></c:legend></c:chart></c:chartSpace>'
}
export function workbook(d){
  const tabs=[]
  const add=(name,items,formula=true)=>{if(items.length)tabs.push([name,items,formula])}
  const stats=Object.keys(d.totals).map(k=>({name:label(k),current:d.totals[k],previous:d.previous[k],change:d.previous[k]>0?(d.totals[k]/d.previous[k]-1)*100:null,unit:fields[k]?.unit}))
  add('Executive Summary',stats.length?stats:[{name:'No compatible totals',notes:'Review detail sheets and reconciliation.'}])
  add('Daily Performance',d.trend)
  for(const [name,key] of [['Weekly','week'],['Monthly','month']])add(name,periods(d,key))
  add('Platform Comparison',d.comparison.map(p=>({...p,basis:p.basis?label(p.basis):''})))
  const names={campaign:'Campaign Analysis',group:'Ad Groups and Sets',ad:'Individual Ads',audience:'Audience Analysis',keyword:'Keywords',term:'Search Terms',creative:'Creative Analysis',placement:'Placements',location:'Locations',device:'Devices',domain:'Auction Insights',event:'Events',headline1:'Ad Copy'}
  for(const section of ['Performance','Audience','Creatives'])for(const key of available(d,section)){
    add(names[key]||label(key).slice(0,31),detail(d,key))
  }
  const raw=sourceRows(d)
  for(const [name,re] of [['Video Performance',/^(video|views|thruplays|watchTime|completionRate)/],['Conversions and Revenue',/^(purchase|conversion|order|value|sales|revenue|leads|results)/]]){
    const keys=keysOf(raw).filter(k=>re.test(k))
    add(name,raw.filter(r=>keys.some(k=>r[k]!=null)).map(r=>Object.fromEntries(['source','sheet','line','role','from','to','campaign','ad',...keys].map(k=>[k,r[k]]))),false)
  }
  add('Performance Highlights',d.highlights.flatMap(p=>p.items.map(h=>({
    platform:p.platform,highlight:h.title,name:h.name,metric:label(h.metric),amount:h.value,
    unit:fields[h.metric].unit==='currency'?p.currency:fields[h.metric].unit,
    volume:h.count,measure:h.other?label(h.other):'',spendPercent:h.share
  }))),false)
  add('Strategic Insights',d.insights)
  if(d.strategy)add('Next Period Strategy',d.strategy.split('\n').filter(Boolean).map(line=>({Plan:line})))
  add('Targets and Recommendations',d.insights.map(({title,action,experiment,measure})=>({title,action,experiment,measure})))
  add('Metric Glossary',glossary(d))
  add('Reconciliation',[...d.sources.map(s=>({source:s.name,role:s.role,version:s.id,sha256:s.fingerprint})),...d.warnings.map(notes=>({notes}))])
  add('Organized Source Data',raw,false)
  const caption=[d.client,d.from+' – '+d.to,d.currency||'Separate currencies','Blank = unavailable. Source rows may overlap.'].join('   /   ')
  const hasChart=!!(d.currency&&d.totals.spend&&d.comparison.length>1)
  const files=[['_rels/.rels',rels([['officeDocument','xl/workbook.xml']])],['xl/styles.xml',styles]]
  const mime='application/vnd.openxmlformats-officedocument.'
  const types=[['xl/workbook.xml','spreadsheetml.sheet.main'],['xl/styles.xml','spreadsheetml.styles']]
  tabs.forEach(([title,rows,formula],i)=>{
    const path='xl/worksheets/sheet'+(i+1)+'.xml'
    files.push([path,sheet(title,rows,caption,hasChart&&!i,formula)])
    types.push([path,'spreadsheetml.worksheet'])
  })
  if(hasChart){
    files.push(['xl/worksheets/_rels/sheet1.xml.rels',rels([['drawing','../drawings/drawing1.xml']])],
      ['xl/drawings/_rels/drawing1.xml.rels',rels([['chart','../charts/chart1.xml']])],
      ['xl/charts/chart1.xml',barChart(d.comparison)],
      ['xl/drawings/drawing1.xml','<xdr:wsDr xmlns:xdr="'+drawing+'spreadsheetDrawing" xmlns:a="'+drawing+'main" xmlns:r="'+R+'"><xdr:oneCellAnchor><xdr:from><xdr:col>6</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>3</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:ext cx="4400000" cy="2700000"/><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="2" name="Spend"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm/><a:graphic><a:graphicData uri="'+drawing+'chart"><c:chart xmlns:c="'+drawing+'chart" r:id="rId1"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>'])
    types.push(['xl/charts/chart1.xml','drawingml.chart'],['xl/drawings/drawing1.xml','drawing'])
  }
  files.push(['xl/workbook.xml','<workbook xmlns="'+main+'" xmlns:r="'+R+'"><sheets>'+tabs.map(([name],i)=>'<sheet name="'+xml(name)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets><calcPr fullCalcOnLoad="1"/></workbook>'],
    ['xl/_rels/workbook.xml.rels',rels([...tabs.map((_,i)=>['worksheet','worksheets/sheet'+(i+1)+'.xml']),['styles','styles.xml']])],
    ['[Content_Types].xml','<Types xmlns="'+ns+'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+types.map(([p,k])=>'<Override PartName="/'+p+'" ContentType="'+mime+k+'+xml"/>').join('')+'</Types>'])
  return archive(files,true)
}
export function paper(d,css){
  const heading=(n,title)=>'<header><strong>NETGAIN  /  STUDIO</strong><span>'+esc(d.from)+' – '+esc(d.to)+' &nbsp; / &nbsp; '+n+'</span></header><h1>'+esc(title)+'</h1>'
  return '<!doctype html><html><meta charset="utf-8"><style>'+css+
    '@page{size:A4;margin:15mm}body{font:14px Arial,sans-serif;margin:0;color:#152d2a;print-color-adjust:exact;-webkit-print-color-adjust:exact}header{display:flex;justify-content:space-between;color:#087859;font-size:12px;letter-spacing:1px;border-bottom:2px solid #087859;padding-bottom:13px}h1{font-size:27px;letter-spacing:-.7px;margin:21px 0 7px}.ar .ar-grid:has(>:nth-child(2)){grid-auto-flow:column;grid-template-columns:1.6fr 1fr;gap:12px}.ar .ar-cards{grid-auto-flow:column;grid-template-columns:none}.ar .ar-cards section:last-child{grid-column:auto!important}.ar .ar-cards strong{font-size:19px}.ar .ar-split{min-height:140px}.ar .ar-split svg{max-width:100px}.ar .ar-scroll{overflow:visible;max-height:none}.ar table{table-layout:fixed}.ar :is(td,th){font-size:10px;white-space:normal;padding:6px 3px;min-width:0!important;position:static}.ar section,.finding{break-inside:avoid}.finding{border-top:1px solid #d4dfdb;padding:12px 0;line-height:1.5;overflow-wrap:anywhere}.finding b{color:#087859}.finding p{margin:5px 0}.plan{white-space:pre-line;line-height:1.55;overflow-wrap:anywhere}.next{break-before:page}</style><body>'+
    heading('01',d.client+' · Advertising performance')+'<p>'+esc(d.currency||'Currency varies by source')+' &nbsp; / &nbsp; '+d.sources.length+' sources</p><div class="ar">'+overview(d,{},true)+'</div>'+
    '<h2>What stands out</h2>'+d.insights.slice(0,3).map(i=>'<div class="finding"><b>'+esc(i.title)+'</b><p>'+esc(i.evidence)+' '+esc(i.impact)+'</p></div>').join('')+
    '<div class="next">'+heading('02','Decisions for the next period')+'</div>'+d.insights.slice(0,4).map(i=>'<div class="finding"><b>'+esc(i.title)+' · '+esc(i.priority)+' priority</b><p>'+esc(i.action)+' '+esc(i.experiment)+'</p><small>Measure · '+esc(i.measure)+'</small></div>').join('')+
    '<h2>Next period strategy</h2><div class="plan">'+esc(d.strategy||'No approved plan for this period.')+'</div></body></html>'
}
