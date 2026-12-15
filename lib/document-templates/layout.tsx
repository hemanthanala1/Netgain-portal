import { readDetails, headings } from './details'
import type { DocumentCategory } from './types'
import React from 'react'
import type { PdfPayload } from '../pdf-template'
import { allocateMilestones, SYSTEM_TEMPLATES, type Layout } from './defaults'
import { guideNarrativeSections } from './narrative-layout'
import { amountInWords, formatMoney } from './renderer'

type Primitives = { View: React.ElementType; Text: React.ElementType; Image: React.ElementType }
const clean = (s: unknown) => typeof s === 'string' ? s.replace(/\*\*/g, '').trim() : ''
const date = (s: unknown) => {
  const value = clean(s)
  if (!value || !Number.isFinite(Date.parse(value))) return value
  return new Date(value).toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric', timeZone:'Asia/Kolkata' })
}
const lines = (...parts: unknown[]) => [...new Set(parts.map(clean).filter(Boolean))].join('\n')
const money = (n: number) => formatMoney(Math.round(n * 100) / 100)
export function invoiceBalance(p: Partial<PdfPayload>) {
  const total = Number(p.grandTotal) || 0
  const paid = p.paidAt || p.status?.toLowerCase() === 'paid' ? total : Number(p.templateFields?.paidAmount) || 0
  return Math.max(0, Math.round((total - paid - (Number(p.templateFields?.credits) || 0)) * 100) / 100)
}

function HtmlBox({children,style}: React.PropsWithChildren<{style?: React.CSSProperties}>) {
  return <div style={{display:'flex',flexDirection:'column',minWidth:0,whiteSpace:'pre-wrap',overflowWrap:'anywhere',borderStyle:'solid',borderWidth:0,...style}}>{children}</div>
}
function HtmlImage({src,style}: {src:string;style:React.CSSProperties}) {
  return React.createElement('img',{src,style,alt:''})
}
const html = {View:HtmlBox,Text:HtmlBox,Image:HtmlImage}

// One layout tree for the local draft and the server's paginated PDF.
// Numeric dimensions are points in PDF and scaled CSS pixels in the editor.
export function DocumentLayout({payload:p, primitives, layout, logo}: {
  payload: Partial<PdfPayload>; primitives?: Primitives; layout?: Layout; logo?:string
}) {
  const {View,Text,Image} = primitives || html
  const spec = SYSTEM_TEMPLATES.find(t => t.id === p.templateId)
  const mode = layout || spec?.layout || 'netgain'
  const minimal = mode === 'minimal', classic = mode === 'classic', business = mode === 'business'
  const letter = mode === 'letterhead', modern = mode === 'modern'
  const invoice = p.docType === 'Invoice', quote = p.docType === 'Quotation', agreement = p.docType === 'Agreement'
  const f = p.templateFields || {}, c = p.companySettings || {}, buyer = p.clientInfo || {}
  const bank = p.bankSettings || {}, docs = p.docsSettings || {}
  const category = p.docType as DocumentCategory
  const details = readDetails(category,docs.customTerms)
  const name = c.name || 'Netgain Studio'
  const title = p.docType === 'SOW' ? 'Scope of Work' : agreement ? clean(f.agreementType) || 'Service Agreement' : p.docType
  const accent = minimal ? '#20242b' : c.accentColor || spec?.accentColor || c.primaryColor || '#2263c9'
  const tint = spec?.bgBannerColor || '#edf4ff'
  const ink = '#142237', muted = '#465870', rule = '#d2dce9'
  const row = {flexDirection:'row',justifyContent:'space-between'}
  const label = {fontSize:8,fontWeight:'bold',letterSpacing:0.8,color:accent}
  const small = {fontSize:9,color:muted,lineHeight:1.45}
  const heading = {fontSize:11,fontWeight:'bold',color:accent,marginBottom:4,marginTop:12}
  const total = Number(p.grandTotal) || 0, discount = Number(p.discountTotal) || 0
  const subtotal = Number(p.subtotal ?? total), tax = Number(docs.gstRate)>0 ? Math.round((total - subtotal + discount)*100)/100 : 0
  const balance = invoiceBalance(p)
  const items = [...(p.items || [])]
  if (quote && p.adBudgetBillThrough && p.adBudget && !items.some(i=>/^(Advertising budget|Ad Budget)/i.test(i.serviceName))) {
    items.push({serviceName:'Advertising budget',finalPrice:p.adBudget,quantity:1,pricing_model:'monthly'})
  }
  const isMonthly = (i: typeof items[number]) => /monthly|recurring/i.test(i.pricing_model || '')
  const groups = quote ? [items.filter(i=>!isMonthly(i)),items.filter(isMonthly)].filter(g=>g.length) : [items]
  const split = groups.length > 1
  const monthly = groups.length && groups[0].length && isMonthly(groups[0][0])
  const lineNet = (item:typeof items[number]) => item.finalPrice * (item.quantity || 1) - (item.discount || 0)
  const net = items.reduce((sum,item)=>sum+lineNet(item),0)
  const once = split && net > 0 ? Math.round(total*groups[0].reduce((sum,item)=>sum+lineNet(item),0)/net*100)/100 : total
  const schedule = quote && !monthly ? allocateMilestones(once,p.paymentScheduleObj?.points) : []
  const commercialTerms = clean(details.Terms || docs.extraTerms).split('\n').filter(line => {
    if (/^\s*-?\s*One-time services:/i.test(line)) return !monthly && !schedule.length
    if (/^\s*-?\s*Monthly (recurring services|retainers):/i.test(line)) return monthly || split
    return true
  }).join('\n')
  const picture = c.logo?.startsWith('data:image/') ? c.logo : logo
  const sig = p.signatureDetails
  const authorized = (invoice ? c.sigInvoice : quote ? c.sigQuotation : agreement ? c.sigAgreement : c.sigSow)!==false
  const signature = authorized ? c.signature || p.founderSettings?.signature : undefined
  const stamp = authorized && c.stamp?.startsWith('data:image/') ? c.stamp : undefined
  const due = invoice ? 'Due' : quote ? 'Valid until' : 'Ends'
  const meta = [
    [agreement ? 'Effective' : 'Issued',date(f.effectiveDate || p.date)],
    [due,date(quote || invoice ? p.validUntil : f.endDate)],
    ['Quotation',clean(f.quotationRef || f.sourceQuotationRef)],['SOW',clean(f.sowRef)],
    ['Agreement',details['Agreement reference'] || clean(f.agreementRef)],['Billing',lines(f.paymentScheduleEntry,details['Billing type'] || f.billingType)],
    ['Period',details['Billing period'] || clean(f.billingPeriod)],['PO',details['Purchase order'] || clean(f.purchaseOrder)],
  ].filter(([,value])=>value)
  const parties = [
    [invoice?'BILLED BY':agreement?'SERVICE PROVIDER':'PREPARED BY',name,lines(c.address,c.email,c.phone,c.gst && 'GSTIN '+c.gst,(invoice||quote) && c.pan && 'PAN '+c.pan)],
    [invoice?'BILLED TO':agreement?'CLIENT':'PREPARED FOR',p.companyName || p.clientName,
      lines(p.companyName!==p.clientName && p.clientName,buyer.address,buyer.email,buyer.mobile,buyer.gst && 'GSTIN '+buyer.gst)],
  ]
  function section(title:string,body:unknown,key=title) {
    const value = clean(body)
    return value ? <View key={key}>
      <Text minPresenceAhead={27} style={heading}>{title}</Text>
      <Text style={{lineHeight:1.48}} orphans={2} widows={2}>{value}</Text>
    </View> : null
  }
  function amount(label:string,value:number,strong=false) {
    return <View wrap={false} style={{...row,padding:strong?7:3,backgroundColor:strong?tint:'#fff',color:strong?accent:ink,fontWeight:strong?'bold':'normal',fontSize:strong?11:9}}>
      <Text>{label}</Text><Text>{money(value)}</Text>
    </View>
  }
  const narrative = !invoice && !quote ? guideNarrativeSections(agreement?'Agreement':'SOW',f,items,details.Terms) : []
  if (!quote && !invoice) {
    for (const key of headings[category]) {
      if (key !== 'Project' && clean(details[key])) narrative.push({title:key,lines:[details[key]]})
    }
  }
  const mark = <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
    {!minimal && picture && <Image src={picture} style={{width:37,height:35,objectFit:'contain'}}/>}
    <View style={{maxWidth:204}}><Text style={{fontSize:letter?19:15,lineHeight:1.35,fontWeight:'bold',color:ink}}>{name}</Text>
      {docs.tagline && <Text style={small}>{docs.tagline}</Text>}
      {c.website && <Text style={small}>{c.website}</Text>}</View>
  </View>
  const titleBlock = <View style={{maxWidth:320,textAlign:classic?'center':minimal || business?'left':'right'}}>
    <Text style={{color:accent,fontWeight:'bold',fontSize:23,lineHeight:1.35}}>{title}</Text>
    <Text style={{fontSize:10,color:muted,marginTop:2}}>{p.docNumber}</Text>
  </View>
  return <View style={{color:ink,fontSize:10,lineHeight:1.4}}>
    <View wrap={false}>
      <View style={{...row,alignItems:'center',flexDirection:classic?'column':minimal||business?'row-reverse':'row',
        backgroundColor:modern?tint:'#fff',padding:modern?12:0,paddingBottom:11,borderBottomWidth:minimal?0.8:2,borderBottomColor:accent}}>
        {!classic && mark}
        {letter ? <Text style={{...small,textAlign:'right'}}>{lines(c.email,c.phone)}</Text> : titleBlock}
      </View>
      {letter && <View style={{...row,alignItems:'center',marginTop:8}}><Text style={{fontSize:19,lineHeight:1.4,fontWeight:'bold'}}>{title}</Text><Text>{p.docNumber}</Text></View>}
      <View style={{flexDirection:'row',flexWrap:'wrap',gap:12,paddingTop:8,paddingBottom:9}}>
        {meta.map(([key,value])=><Text key={key} style={small}>{key+'   '+value}</Text>)}
      </View>
      {business && !split && amount(invoice?'Balance due':monthly?'Monthly fee':'Quoted amount',invoice?balance:total,true)}
      <View style={{...row,gap:classic?0:10,marginTop:3}}>
        {parties.map(([key,party,details],i)=><View key={key} style={{flex:1,padding:minimal||letter?0:10,
          borderWidth:classic?0.7:0,borderColor:rule,backgroundColor:minimal||classic||letter?'#ffffff':i?tint:'#f4f7fb'}}>
          <Text style={label}>{key}</Text>
          <Text style={{fontWeight:'bold',fontSize:11,marginTop:3,marginBottom:3}}>{party}</Text>
          {details && <Text style={small}>{details}</Text>}
        </View>)}
      </View>
    </View>
    {!agreement && p.projectTitle && !p.projectTitle.startsWith(p.docType+' - ') && <Text style={{...heading,color:ink}}>{p.projectTitle}</Text>}
    {agreement && details.Project && <Text style={{...heading,color:ink}}>{details.Project}</Text>}
    {quote && section('Overview',details.Overview || f.summary)}
    {quote || invoice ? <>
      {groups.map((group,index)=><View key={index} style={{marginTop:10}}>
        {group.length>0 && <View fixed minPresenceAhead={36} style={{flexDirection:'row',backgroundColor:minimal?'#fff':accent,
          color:minimal?ink:'#fff',padding:7,fontSize:9,fontWeight:'bold',borderBottomWidth:1,borderBottomColor:accent}}>
          <Text style={{width:'47%'}}>{quote && isMonthly(group[0])?'Monthly services':split?'One-time services':'Service'}</Text>
          <Text style={{width:'8%',textAlign:'right'}}>Qty</Text>
          <Text style={{width:'22%',textAlign:'right'}}>Rate</Text>
          <Text style={{width:'23%',textAlign:'right'}}>Amount</Text>
        </View>}
        {group.map((item,i)=>{
          const detail = lines(...(item.deliverables||[]),item.discount && 'Discount '+money(item.discount))
          return <View key={i} wrap={detail.length+item.serviceName.length>450} style={{flexDirection:'row',padding:7,borderBottomWidth:0.6,borderBottomColor:rule,
            backgroundColor:modern && i%2?tint:'#ffffff',fontSize:9.5}}>
            <View style={{width:'47%',paddingRight:5}}><Text style={{fontWeight:'bold'}}>{item.serviceName}</Text>
              {detail && <Text style={{...small,marginTop:2}}>{detail}</Text>}</View>
            <Text style={{width:'8%',textAlign:'right'}}>{item.quantity||1}</Text>
            <Text style={{width:'22%',textAlign:'right'}}>{money(item.finalPrice)}</Text>
            <Text style={{width:'23%',textAlign:'right',fontWeight:'bold'}}>{money(lineNet(item))}</Text>
          </View>
        })}
      </View>)}
      <View wrap={false} style={{...row,marginTop:10,gap:14}}>
        <View style={{flex:1}}>
          {invoice && balance>0 && (bank.bank || bank.upiId || bank.accountNumber) && <>
            <Text style={label}>PAYMENT DETAILS</Text>
            <View style={{flexDirection:'row',gap:7,marginTop:5,alignItems:'center'}}>
              {bank.qrCodeDataUrl && <Image src={bank.qrCodeDataUrl} style={{width:76,height:76}}/>}
              <Text style={{...small,flex:1}}>{lines(bank.accountName,bank.bank,bank.accountNumber && 'A/c '+bank.accountNumber,bank.ifsc && 'IFSC '+bank.ifsc,bank.upiId && 'UPI '+bank.upiId)}</Text>
            </View>
          </>}
          {invoice && <Text style={{...small,marginTop:5}}>{amountInWords(total)}</Text>}
          {!!p.adBudget && <Text style={small}>{'Advertising budget '+money(p.adBudget)+(p.adBudgetBillThrough?' billed through Netgain':' paid directly by client and excluded from fees')}</Text>}
        </View>
        <View style={{width:224}}>
          {!split && amount('Subtotal',subtotal)}
          {!split && discount>0 && amount('Discount',-discount)}
          {!split && tax>0 && amount('GST'+(Number(docs.gstRate)?' ('+docs.gstRate+'%)':''),tax)}
          {split ? <>{amount('One-time total',once,true)}{amount('Monthly total',total-once,true)}</> :
            amount(invoice?'Invoice total':monthly?'Monthly total':'Total',total,true)}
          {invoice && <>
            {Number(f.credits)>0 && amount('Credits',Number(f.credits))}
            {balance<total && amount('Received',total-balance-(Number(f.credits)||0))}
            {amount('Balance due',balance,true)}
            <Text style={{...small,textAlign:'right',marginTop:4}}>{balance===0?'Paid'+(p.paidAt?' · '+p.paidAt:''):balance<total?'Partially paid':p.status==='overdue'?'Overdue':'Unpaid'}</Text>
          </>}
        </View>
      </View>
      {schedule.length>0 && <View><Text minPresenceAhead={28} style={heading}>Payment schedule</Text>
        {schedule.map((point,i)=><View key={i} wrap={false} style={{...row,padding:4,borderBottomWidth:0.5,borderBottomColor:rule}}>
          <Text style={{flex:1}}>{point.label}</Text><Text>{point.pct}%</Text><Text style={{width:120,textAlign:'right'}}>{money(point.amount)}</Text>
        </View>)}</View>}
      {quote && section('Timeline',details.Timeline || f.timeline)}
      {quote && section('Exclusions',details.Exclusions || f.exclusions)}
      {invoice && balance>0 && section('Payment instructions',docs.invoicePaymentInstructions)}
      {section(invoice?'Payment terms':'Commercial terms',invoice ? details.Terms || docs.invoiceTerms : commercialTerms)}
      {section('Notes',lines(f.notes,invoice && docs.invoiceAdditionalText))}
      {invoice && !primitives && section('Additional information',docs.invoiceFooter)}
    </> : <>
      {section('Timeline',lines(f.duration,f.timeline,[date(f.startDate),!agreement && date(f.endDate)].filter(Boolean).join(' – ')))}
      {agreement && total>0 && amount('Agreed fees',total,true)}
      {narrative.map((entry,i)=>section((agreement?String(i+1).padStart(2,'0')+'   ':'')+entry.title,entry.lines.join('\n'),String(i)))}
    </>}
    {(agreement || sig || signature || stamp) && <View wrap={false} style={{...row,gap:28,marginTop:18}}>
      {[false,true].map(client=>{
        if(!agreement && !(client?sig:signature||stamp)) return null
        const image = client?sig?.signatureImage:signature
        return <View key={String(client)} style={{width:'46%'}}>
          <Text style={label}>{client?'CLIENT':'AUTHORISED SIGNATORY'}</Text>
          <View style={{flexDirection:'row',alignItems:'center',minHeight:36,justifyContent:'center',borderBottomWidth:0.6,borderBottomColor:rule,marginBottom:4}}>
            {!client && stamp && <Image src={stamp} style={{width:44,height:40,objectFit:"contain"}}/>}
            {image?.startsWith('data:image/') ? <Image src={image} style={{width:112,height:34,objectFit:'contain'}}/> :
              client && sig?.signatureText ? <Text style={{fontFamily:['AlexBrush','Sacramento'].includes(sig.signatureFont||'')?sig.signatureFont:'DancingScript',fontSize:18,lineHeight:1.4}}>{sig.signatureText}</Text> : null}
          </View>
          <Text style={small}>{client?lines(sig?.clientName || p.clientName,sig?.signedAt,sig?.verificationId):lines(p.founderSettings?.name || name,p.founderSettings?.designation)}</Text>
        </View>
      })}
    </View>}
  </View>
}
