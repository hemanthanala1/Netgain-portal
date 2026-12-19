import {archive} from './export.mjs'
import {fields} from './fields.mjs'
import {display} from './analyzer.mjs'

const esc=x=>String(x??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const col=n=>n<26?String.fromCharCode(65+n):col(Math.floor(n/26)-1)+col(n%26)
const main='http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const relations=items=>'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+items.map(([type,path],i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+rel+'/'+type+'" Target="'+path+'"/>').join('')+'</Relationships>'
const palette=[['1B5E20','E8F5E9'],['2E7D32','E8F5E9'],['1565C0','E3F2FD'],['4A148C','F3E5F5'],['00695C','E0F2F1'],['D85B00','FFF3E0'],['37474F','ECEFF1']]
const quote=s=>'"'+String(s).replaceAll('"','""')+'"'
const criteria=s=>quote('='+String(s).replace(/[~*?]/g,'~$&'))
const num=k=>['cpr','spend','cpc'].includes(k)?164:k==='ctr'?10:3
const cell=(value,format=0,formula='')=>({value,format,formula})
const safeRatio=(a,b)=>'IF(AND(ISNUMBER('+a+'),ISNUMBER('+b+'),'+b+'>0),'+a+'/'+b+',"-")'
const fmtDate=s=>new Date(s+'T00:00:00Z').toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric',timeZone:'UTC'})
function packageFile(sheets,sign){
  const files=[],styles=[],styleKeys=new Map()
  function style(kind,bg,format){
    const id=[kind,bg,format].join('/')
    if(!styleKeys.has(id)){
      const title=kind==='banner',light=kind==='heading'||kind==='total'
      const font=title?2:light?1:kind==='label'?3:0
      const align=light?'center':format?'right':'left'
      styleKeys.set(id,styles.length)
      styles.push('<xf numFmtId="'+format+'" fontId="'+font+'" fillId="'+bg+'" borderId="1" xfId="0" applyAlignment="1" applyNumberFormat="1" applyFill="1" applyFont="1" applyBorder="1"><alignment vertical="center" horizontal="'+align+'" wrapText="1" indent="'+(light?0:1)+'"/></xf>')
    }
    return styleKeys.get(id)
  }
  style('data',0,0)
  for(const [index,s] of sheets.entries()){
    const merges=[],widths=[...s.widths]
    const lines=s.rows.map(({cells,kind,merge,height,shade},j)=>{
      if(merge)merges.push(merge)
      const bg=kind==='total'?2:['banner','heading'].includes(kind)?3+2*s.color:shade?4+2*s.color:0
      const line=cells.map((item,k)=>{
        if(item===undefined)return ''
        const {value,format,formula}=item&&typeof item==='object'?item:cell(item)
        const address=col(k)+(j+1)
        const text=typeof value==='string',t=text?(formula?'str':'inlineStr'):'n'
        const v=text&&!formula?'<is><t xml:space="preserve">'+esc(value)+'</t></is>':value==null?'':'<v>'+esc(value)+'</v>'
        const id=style(kind,bg,format)
        if(!merge&&k<s.widths.length&&text){
          const size=Math.max(...value.split('\n').map(l=>l.length))
          widths[k]=Math.min(54,Math.max(widths[k],size+5))
          height=Math.max(height,Math.ceil((size+3)/Math.max(1,widths[k]-3))*17+6)
        }
        return '<c r="'+address+'" s="'+id+'" t="'+t+'">'+(formula?'<f>'+esc(formula)+'</f>':'')+v+'</c>'
      }).join('')
      return '<row r="'+(j+1)+'" ht="'+Math.min(409,height)+'" customHeight="1">'+line+'</row>'
    }).join('')
    const columns=widths.map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join('')
    const hidden=s.helpers?'<col min="'+(widths.length+1)+'" max="'+(widths.length+s.helpers)+'" hidden="1" width="12" customWidth="1"/>':''
    const pane='<pane ySplit="'+s.frozen+'" topLeftCell="A'+(s.frozen+1)+'" activePane="bottomLeft" state="frozen"/>'
    const xml='<worksheet xmlns="'+main+'"><sheetPr><tabColor rgb="FF'+palette[s.color][0]+'"/></sheetPr><sheetViews><sheetView workbookViewId="0" showGridLines="0">'+pane+'</sheetView></sheetViews><cols>'+columns+hidden+'</cols><sheetData>'+lines+'</sheetData>'+
      (merges.length?'<mergeCells count="'+merges.length+'">'+merges.map(m=>'<mergeCell ref="'+m+'"/>').join('')+'</mergeCells>':'')+'</worksheet>'
    files.push(['xl/worksheets/sheet'+(index+1)+'.xml',xml])
  }
  const colors=['19332D',...palette.flat()]
  const fills=colors.map(c=>'<fill><patternFill patternType="solid"><fgColor rgb="FF'+c+'"/><bgColor indexed="64"/></patternFill></fill>').join('')
  const fonts=['172F31','FFFFFF','FFFFFF','173F33'].map((c,i)=>'<font>'+(i?'<b/>':'')+'<sz val="'+(i===2?14:11)+'"/><color rgb="FF'+c+'"/><name val="Calibri"/></font>').join('')
  const border=['left','right','top','bottom'].map(side=>'<'+side+' style="thin"><color rgb="FFD4DFDF"/></'+side+'>').join('')
  files.push(['xl/styles.xml','<styleSheet xmlns="'+main+'"><numFmts count="2"><numFmt numFmtId="164" formatCode="&quot;'+esc(sign)+'&quot;#,##0.00"/><numFmt numFmtId="165" formatCode="#,##0.00"/></numFmts><fonts count="4">'+fonts+'</fonts><fills count="'+(colors.length+2)+'"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'+fills+'</fills><borders count="2"><border/><border>'+border+'</border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="'+styles.length+'">'+styles.join('')+'</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'])
  files.push(['xl/workbook.xml','<workbook xmlns="'+main+'" xmlns:r="'+rel+'"><sheets>'+sheets.map((s,i)=>'<sheet name="'+s.name+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets><calcPr calcMode="auto" fullCalcOnLoad="1" forceFullCalc="1"/></workbook>'])
  files.push(['_rels/.rels',relations([['officeDocument','xl/workbook.xml']])],['xl/_rels/workbook.xml.rels',relations([...sheets.map((_,i)=>['worksheet','worksheets/sheet'+(i+1)+'.xml']),['styles','styles.xml']])])
  const types=[['workbook','sheet.main'],['styles','styles'],...sheets.map((_,i)=>['worksheets/sheet'+(i+1),'worksheet'])]
  files.push(['[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+types.map(([path,type])=>'<Override PartName="/xl/'+path+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.'+type+'+xml"/>').join('')+'</Types>'])
  return archive(files,true)
}

function page(name,color,widths,frozen){
  const rows=[]
  return {name,color,widths,frozen,rows,
    add(cells,kind='data',shade=false,height=24,merge=''){rows.push({cells,kind,shade,height,merge})},
    banner(value,kind='banner',height=32,shade=false){
      const n=rows.length+1
      this.add([value],kind,shade,height,'A'+n+':'+col(widths.length-1)+n)
    }}
}
export function analysisWorkbook(a,doc,original,title){
  const sheet=doc.sheets[a.index],header=sheet.header-1
  const cols={}
  for(const c of sheet.cols)if(!Object.hasOwn(cols,c.id))cols[c.id]=c.i
  const rawRows=original.slice(header)
  if(!rawRows.length||!rawRows[0].length)throw Error('Original headers unavailable.')
  const raw=page('Raw Data',6,sheet.cols.map(c=>Math.min(40,Math.max(13,c.h.length+4))),1)
  raw.add(rawRows[0].map(String),'heading',false,36)
  const lookup=new Map(doc.rows.filter(r=>r.sheet===a.index).map(r=>[r.line,r]))
  for(let i=1;i<rawRows.length;i++){
    const r=lookup.get(i+header+1)
    raw.add(rawRows[i].map((v,j)=>{
      const id=sheet.cols[j]?.id,unit=fields[id]?.unit
      if(v instanceof Date)return v.toISOString().slice(0,10)
      if(v===''||v==null)return cell(null)
      if(r&&typeof v==='string'&&Number.isFinite(r.m[id])&&cols[id]===j&&unit!=='percent')v=r.m[id]
      if(typeof v==='number')return cell(v,unit==='currency'?164:Number.isInteger(v)?3:165)
      return String(v)
    }),'data',i%2===1)
  }
  const range=k=>"'Raw Data'!"+col(cols[k])+'2:'+col(cols[k])+rawRows.length
  const period=fmtDate(a.from)+' – '+fmtDate(a.to)
  const summary=page('Executive Summary',0,[44,20,18,18,18],3)
  const sheets=[summary],locations=new Map()
  const names={campaign:'Campaign',group:'Ad Set',age:'Age Group',gender:'Gender',ad:'Ad Name',context:'Ad Set (context)',reach:'Reach',impressions:'Impressions',spend:'Amount Spent',clicks:a.clickLabel,ctr:'CTR (%)',results:a.result.name,cpr:'Cost Per '+a.result.unit,cpc:'CPC'}
  const layouts=[
    ['campaign','Campaign Performance',['campaign','reach','impressions','spend','clicks','ctr','cpc','results','cpr']],
    ['group','Ad Set Performance',['campaign','group','reach','impressions','spend','clicks','ctr','results','cpr','cpc']],
    ['age','Age Group Performance',['age','reach','impressions','spend','clicks','ctr','results','cpr','cpc']],
    ['gender','Gender Performance',['gender','reach','impressions','spend','clicks','ctr','results','cpr','cpc']],
    ['ad','Ad-Level Performance',['ad',...(a.sets.gender.length&&a.sets.group.length?['context']:[]),'impressions','spend','clicks','ctr','results','cpr']]
  ]
  for(const [idx,[key,label,keys]] of layouts.entries()){
    const records=a.sets[key]
    if(!records.length)continue
    const split=idx>=2
    const s=page(label,idx+1,keys.map(k=>['campaign','group','ad','context'].includes(k)?26:15),2)
    sheets.push(s)
    const column=k=>col(keys.indexOf(k))
    const line=(r,total=false)=>{
      const n=s.rows.length+1
      const ref=k=>column(k)+n
      const args=[range('campaign'),criteria(r.campaign??r.name)]
      if(key!=='campaign')args.push(range(a.dims[key]),criteria(r.criterion))
      const cells=keys.map(k=>{
        if(k==='campaign')return total?'TOTAL':r.campaign||r.name
        if(k===key)return key==='gender'?r.name.replace(/^./,x=>x.toUpperCase()):r.name
        if(k==='context')return r.context
        const field=a.measures[k]
        const params=k==='results'&&a.result.type?[...args,range('indicator'),criteria(a.result.type)]:args
        const formula=k==='ctr'?safeRatio(ref('clicks'),ref('impressions')):k==='cpr'?safeRatio(ref('spend'),ref('results')):k==='cpc'?safeRatio(ref('spend'),ref('clicks')):
          !field?'':total?'SUM('+column(k)+'3:'+column(k)+(n-1)+')':'SUMIFS('+[range(field),...params].join(',')+')'
        return cell(r[k]??'-',k==='results'&&r[k]!=null&&!Number.isInteger(r[k])?165:num(k),formula)
      })
      const at=k=>"'"+label+"'!"+ref(k)
      locations.set(r,{at,name:at(key),spend:at('spend'),results:at('results'),cpr:at('cpr'),n,keys,s})
      s.add(cells,total?'total':'data',n%2===1)
    }
    const groups=new Map()
    for(const r of records){
      const id=split?r.campaign:''
      if(!groups.has(id))groups.set(id,[])
      groups.get(id).push(r)
    }
    for(const [name,list] of groups){
      if(s.rows.length)s.add([], 'data',false,10)
      s.banner(split?name+' — '+(key==='ad'?'Ad-Level Breakdown':'By '+names[key]):label+' — '+period)
      s.add(keys.map(k=>names[k]+(['cpc','spend','cpr'].includes(k)?' ('+a.sign+')':'')),'heading',false,34)
      for(const r of list)line(r)
    }
    if(key==='campaign')line(a.totals,true)
  }
  const t=a.totals,p=a.primary,primary=locations.get(p)
  const totalRef=k=>locations.get(t).at(k)
  summary.banner(title+' — '+a.platform+' Performance Report','banner',38)
  summary.banner('Reporting Period: '+period,'label',26,true)
  summary.add([], 'data',false,8)
  summary.banner('Overall Account Totals (All Campaigns)')
  summary.add(['Metric','Value','','',''],'heading')
  const stat=(label,k,value,f)=>{
    const n=summary.rows.length+1
    summary.add([label,cell(value??'-',k==='results'&&value!=null&&!Number.isInteger(value)?165:num(k),f)],'label',n%2===0,30,'B'+n+':E'+n)
  }
  for(const k of ['spend','reach','impressions','clicks','ctr','results'])
    stat((k==='ctr'?'Overall ':'Total ')+names[k],k,t[k],k==='ctr'?safeRatio('B9','B8'):totalRef(k))
  stat(p.name+' · Spend','spend',p.spend,primary.spend)
  stat(p.name+' · Cost Per '+a.result.unit,'cpr',p.cpr,safeRatio('B12',primary.results))
  stat('Blended cost per '+a.result.unit.toLowerCase(),'cpr',t.cpr,safeRatio('B6','B11'))
  summary.banner('Key Findings — '+period)
  writeFindings(a,summary,locations)
  summary.add([], 'data',false,8)
  summary.banner('Reach sums reported rows and may include repeat viewers. Rankings use the selected export and primary objective.','label',38,true)
  return packageFile([...sheets,raw],a.sign)
}

// Rank on recalculation as well as at export. Hidden helper cells exclude
// non-comparable rows without depending on dynamic-array Excel functions.
function writeFindings(a,summary,locations){
  const addresses=new Map(),ranked=new Map()
  const eligible=new Set(a.sets.campaign.filter(c=>!c.reachOnly).map(c=>c.name))
  for(const key of ['group','age','gender','ad']){
    const rows=a.sets[key].filter(r=>key==='ad'||(key==='group'?eligible.has(r.campaign):r.campaign===a.primary.name))
    if(!rows.length)continue
    const first=locations.get(rows[0]),last=locations.get(rows.at(-1)),s=first.s
    const block=i=>"'"+s.name+"'!"+col(i)+first.n+':'+col(i)+last.n
    const ref=(idx,k)=>'INDEX('+block(first.keys.indexOf(k))+','+idx+')'
    const select=(rule,fn,direction)=>{
      const i=s.widths.length+(s.helpers||0)
      s.helpers=(s.helpers||0)+1
      for(const r of rows){
        const x=locations.get(r)
        const [v,f]=fn(x,r)
        s.rows[x.n-1].cells[i]=cell(v??'-',0,f)
      }
      const range=block(i)
      const idx='MATCH('+direction+'('+range+'),'+range+',0)'
      const fields=Object.fromEntries([key,'spend','results','cpr'].map(k=>[k,ref(idx,k)]))
      ranked.set(key+rule,{...fields,name:fields[key],guard:'COUNT('+range+')>0'})
      return idx
    }
    const max=select('volume',(x,r)=>[r.results>0?r.results:null,'IF('+x.results+'>0,'+x.results+',"-")'],'MAX')
    if(key==='ad'){
      const firstAd=rows.filter(r=>r.results>0).sort((a,b)=>b.results-a.results)[0]
      select('runner',(x,r)=>[r!==firstAd&&r.results>0?r.results:null,'IF(AND('+x.results+'>0,'+(x.n-first.n+1)+'<>'+max+'),'+x.results+',"-")'],'MAX')
    }else select('cost',(x,r)=>[r.cpr,x.cpr],'MIN')
    if(key==='group'){
      select('high',(x,r)=>[r.spend>=a.totals.spend*.01?r.cpr:null,'IF('+x.spend+'>=0.01*\'Executive Summary\'!B6,'+x.cpr+',"-")'],'MAX')
      select('idle',(x,r)=>[r.results===0&&r.spend>0?r.spend:null,'IF(AND('+x.spend+'>0,'+x.results+'=0),'+x.spend+',"-")'],'MAX')
    }
    for(const r of rows)addresses.set(r,key)
  }
  const items=a.findings.map(({title,row,extra,text,rule})=>{
    const key=addresses.get(row)
    const target=ranked.get(key+rule)||locations.get(row)
    const {name,spend,results,cpr,guard}=target
    const money=v=>'IF(ISNUMBER('+v+'),'+quote(a.sign)+'&TEXT('+v+',"#,##0.00"),"-")'
    const label=(key||!a.result.key)?quote(title):'IF('+results+'>0,"Results recorded",'+quote(row.reachOnly?'Reach only':'No recorded results')+')'
    const count=a.result.key?'TEXT('+results+',IF(MOD('+results+',1)=0,"#,##0","#,##0.00"))&'+quote(' '+a.result.name.toLowerCase()):'"results unavailable"'
    const pct=extra?'&" · "&IFERROR(TEXT('+results+'/B11,"0.00%"),"-")&" of results"':''
    const f='"• "&'+label+'&" · "&'+name+'&" — "&'+money(spend)+'&" spent, "&'+count+'&'+quote(', cost per '+a.result.unit.toLowerCase()+' ')+'&'+money(cpr)+pct
    return {text:'• '+text,formula:guard?'IF('+guard+','+f+',"")':f,rule,key}
  })
  for(let i=0;i<items.length;i++){
    const first=items[i],next=items[i+1]
    const pair=(first.rule==='volume'&&['age','ad'].includes(first.key)&&next?.key===first.key)||
      (first.rule==='high'&&next?.rule==='idle')
    const list=pair?[first,items[++i]]:[first]
    const text=list.map(r=>r.text).join('\n')
    summary.banner(cell(text,0,list.map(r=>r.formula).join('&CHAR(10)&')),'data',Math.max(48,list.length*43),i%2===0)
  }
}
