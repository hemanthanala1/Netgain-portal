import React from 'react'
import { Document, Page, View, Text, StyleSheet, Image } from '@react-pdf/renderer'
import type { PdfPayload } from './pdf-template'
import { allocateMilestones } from './document-templates/studio-layout'

const currency = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const money = (value: number) => `₹${currency.format(value)}`
const showDate = (value?: string) => {
  if (!value) return '—'
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(value+'T12:00:00Z') : new Date(value)
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleDateString('en-IN',{ day:'2-digit',month:'short',year:'numeric',timeZone:'Asia/Kolkata' })
}
const cleanLine = (value: unknown) => typeof value === 'string' ? value.replace(/\*\*/g,'').trim() : ''
const localImage = (value?: string) => !!value && /^data:image\/(?:png|jpeg|jpg);base64,/i.test(value)
const make = (accent:string, tint:string) => StyleSheet.create({
  page:{paddingTop:90,paddingBottom:52,paddingHorizontal:42,fontFamily:'NotoSans',fontSize:10,color:'#172622',backgroundColor:'#ffffff',lineHeight:1.4},
  mast:{position:'absolute',top:30,left:42,right:42,flexDirection:'row',justifyContent:'space-between',paddingBottom:10,borderBottomWidth:1,borderBottomColor:accent},
  logo:{height:27,maxWidth:112,objectFit:'contain',marginBottom:3},
  brand:{fontSize:16,fontWeight:'bold',lineHeight:1.25,marginBottom:3,color:accent}, eyebrow:{fontSize:8,color:'#4b5a55',letterSpacing:.55},
  title:{fontSize:25,fontWeight:'bold',color:'#172622',lineHeight:1.08,textAlign:'right'},
  headerRef:{fontSize:9,color:'#4b5a55',textAlign:'right',marginTop:4},
  summary:{flexDirection:'row',borderColor:'#d9e0dc',borderWidth:1,marginBottom:15},
  stat:{flex:1,padding:9}, totalStat:{flex:1.1,padding:9,backgroundColor:tint}, statValue:{fontSize:12,fontWeight:'bold',marginTop:3},
  paid:{fontSize:8,fontWeight:'bold',color:accent,marginTop:2},
  parties:{flexDirection:'row',marginBottom:15}, party:{flex:1,paddingRight:13}, name:{fontSize:11,fontWeight:'bold',marginVertical:3},
  lead:{fontSize:13,fontWeight:'bold',marginBottom:8}, section:{fontSize:10,fontWeight:'bold',color:accent,marginBottom:5},
  th:{flexDirection:'row',backgroundColor:tint,paddingVertical:6,paddingHorizontal:7,fontSize:8,fontWeight:'bold',borderBottomWidth:1,borderBottomColor:accent},
  tr:{flexDirection:'row',paddingVertical:7,paddingHorizontal:7,borderBottomWidth:.6,borderBottomColor:'#d9e0dc'},
  item:{width:'55%',paddingRight:7}, qty:{width:'10%',textAlign:'right'}, rate:{width:'17%',textAlign:'right'}, amount:{width:'18%',textAlign:'right'},
  detail:{fontSize:8.5,color:'#41514b',marginTop:3},
  totals:{width:'45%',alignSelf:'flex-end',marginTop:14,marginBottom:12},
  totalRow:{flexDirection:'row',justifyContent:'space-between',paddingVertical:3,gap:8},
  totalFinal:{flexDirection:'row',justifyContent:'space-between',padding:7,backgroundColor:tint,borderTopWidth:1,borderTopColor:accent,fontWeight:'bold'},
  timeline:{borderTopWidth:1,borderTopColor:'#d9e0dc',paddingTop:8,marginBottom:12},
  sectionBlock:{marginTop:10,marginBottom:3},
  note:{fontSize:9,marginBottom:4,color:'#304039'},
  pay:{flexDirection:'row',justifyContent:'space-between',borderWidth:1,borderColor:'#d9e0dc',padding:10,marginVertical:10},
  payCode:{width:70,height:70,marginLeft:8},
  sig:{marginTop:13,borderTopWidth:1,borderTopColor:'#d9e0dc',paddingTop:8},
  signature:{width:148,height:42,objectFit:'contain',marginBottom:3}, sigText:{fontSize:20,fontFamily:'DancingScript'},
  footer:{position:'absolute',left:42,right:42,bottom:23,borderTopWidth:1,borderTopColor:'#d9e0dc',paddingTop:5,flexDirection:'row',justifyContent:'space-between',fontSize:8,color:'#4b5a55'},
})
type Row = { name:string; details:string[]; qty:number; rate:number }
export function StudioDocumentPdf({payload}: {payload:PdfPayload}) {
  const print = payload.templateId?.includes('-print-v2')
  const s=make(print?'#222222':'#285747',print?'#f4f4f4':'#eef5f1')
  const invoice=payload.docType==='Invoice', paid=invoice&&String(payload.status).toLowerCase()==='paid'
  const company=payload.companySettings??{}, client=payload.clientInfo??{}, docs=payload.docsSettings??{}, bank=payload.bankSettings??{}, fields=payload.templateFields??{}
  const from=company.name||'Netgain Studio', to=payload.companyName||payload.clientName||'Client'
  const rows:Row[]=(payload.items??[]).map(item=>({name:cleanLine(item.serviceName)||'Service',details:(item.deliverables??[]).map(cleanLine).filter(Boolean),qty:Number(item.quantity??1),rate:Number(item.finalPrice)||0}))
  const lineSubtotal=rows.reduce((a,r)=>a+r.qty*r.rate,0), sub=payload.subtotal??lineSubtotal, discount=payload.discountTotal??0
  const taxable=Math.max(0,sub-discount)
  const total=payload.grandTotal??(Math.round(taxable*(1+(Number(docs.gstRate)||0)/100)*100)/100)
  const tax=Math.round((total-taxable)*100)/100
  const number=payload.docNumber||'Draft'
  const isDraft=String(payload.status||'draft').toLowerCase()==='draft' && fields.isPublished!==true
  const pages:Row[][]=[[]]
  // Give continuations their own repeated table headings, without locking long notes to a single page.
  let units=0
  for(const row of rows){
    const weight=1+Math.ceil(row.name.length/48)+row.details.reduce((n,v)=>n+Math.ceil(v.length/58),0)
    const current=pages[pages.length-1]
    if(current.length && units+weight>(pages.length===1?26:42)){pages.push([]);units=0}
    pages[pages.length-1].push(row);units+=weight
  }
  const milestones = invoice?[]:allocateMilestones(total,payload.paymentScheduleObj?.points)
  const milestoneName=invoice?cleanLine(fields.paymentScheduleEntry):''
  const source=cleanLine(fields.sourceQuotationRef)
  const terms=invoice?[docs.invoiceTerms||docs.customTerms, docs.invoiceAdditionalText].filter(Boolean):[docs.customTerms||docs.extraTerms].filter(Boolean)
  const displayTerms=milestones.length ? terms.map(v=>v?.split('\n').filter(line=>!/one.time services:|monthly recurring services:|\b(?:advance|balance)\b.*%|%.*\b(?:advance|balance)\b/i.test(line)).join('\n')) : terms
  const sign=payload.signatureDetails
  const footer=<View style={s.footer} fixed><Text>{cleanLine(docs.invoiceFooter) || `${from}${company.website?` • ${company.website}`:''}`}</Text><Text render={({pageNumber,totalPages})=>`${number}  ·  ${pageNumber}/${totalPages}`}/></View>
  const header=<View style={s.mast} fixed><View>{localImage(company.logo)?<Image src={company.logo!} style={s.logo}/>:<Text style={s.brand}>{from}</Text>}<Text style={s.eyebrow}>{company.email||company.website||''}</Text></View><View><Text style={s.title}>{invoice?'Invoice':'Quotation'}</Text><Text style={s.headerRef}>{number}{isDraft?' · DRAFT':''}</Text></View></View>
  const th=<View style={s.th} wrap={false} minPresenceAhead={25}><Text style={s.item}>SERVICE / DELIVERABLE</Text><Text style={s.qty}>QTY</Text><Text style={s.rate}>UNIT RATE</Text><Text style={s.amount}>AMOUNT</Text></View>
  return <Document title={`${invoice?'Invoice':'Quotation'} ${number}`} author={from}>{pages.map((items,page)=>
    <Page key={page} size="A4" style={s.page}>
      {header}
      {page===0?<><View style={s.summary} wrap={false}>
        <View style={s.stat}><Text style={s.eyebrow}>ISSUED</Text><Text style={s.statValue}>{showDate(payload.date)}</Text></View>
        <View style={s.stat}><Text style={s.eyebrow}>{invoice?'DUE DATE':'VALID UNTIL'}</Text><Text style={s.statValue}>{showDate(payload.validUntil)}</Text></View>
        <View style={s.totalStat}><Text style={s.eyebrow}>{invoice?(paid?'BALANCE DUE':'INVOICE TOTAL'):'QUOTATION TOTAL'}</Text><Text style={s.statValue}>{money(paid?0:total)}</Text>{paid?<Text style={s.paid}>PAID {payload.paidAt||''}</Text>:null}</View>
      </View><View style={s.parties}><View style={s.party}><Text style={s.eyebrow}>{invoice?'BILLED BY':'PREPARED BY'}</Text><Text style={s.name}>{from}</Text>{company.address?<Text>{company.address}</Text>:null}{company.gst?<Text>GSTIN: {company.gst}</Text>:null}</View>
        <View style={s.party}><Text style={s.eyebrow}>{invoice?'BILLED TO':'PREPARED FOR'}</Text><Text style={s.name}>{to}</Text>{payload.clientName&&payload.clientName!==to?<Text>{payload.clientName}</Text>:null}{client.address?<Text>{client.address}</Text>:null}{client.email?<Text>{client.email}</Text>:null}{client.gst?<Text>GSTIN: {client.gst}</Text>:null}</View></View>
      {milestoneName||(!invoice&&payload.projectTitle)?<Text style={s.lead}>{milestoneName||payload.projectTitle}</Text>:null}{source?<Text style={s.note}>Quotation: {source}</Text>:null}</>:<Text style={s.lead}>Line items continued</Text>}
      {items.length?th:null}
      {items.map((item,i)=><View key={i} style={s.tr} wrap={item.name.length+item.details.join('').length>850}>
        <View style={s.item}><Text style={{fontWeight:'bold'}}>{item.name}</Text>{item.details.map((detail,d)=><Text style={s.detail} key={d}>{detail}</Text>)}</View>
        <Text style={s.qty}>{item.qty}</Text><Text style={s.rate}>{money(item.rate)}</Text><Text style={s.amount}>{money(item.qty*item.rate)}</Text>
      </View>)}
      {page===pages.length-1?<><View style={s.totals} wrap={false}>
        {Math.abs(lineSubtotal-sub)>.009&&rows.length?<View style={s.totalRow}><Text>Subtotal adjustment</Text><Text>{money(sub-lineSubtotal)}</Text></View>:null}
        <View style={s.totalRow}><Text>Subtotal</Text><Text>{money(sub)}</Text></View>
        {discount>0?<View style={s.totalRow}><Text>Discount</Text><Text>−{money(discount)}</Text></View>:null}
        {tax!==0?<View style={s.totalRow}><Text>{tax>0?'Tax':'Adjustment'}</Text><Text>{money(tax)}</Text></View>:null}
        <View style={s.totalFinal}><Text>{invoice?'Invoice total':'Quotation total'}</Text><Text>{money(total)}</Text></View>
      </View>
      {milestones.length?<View style={s.timeline}><Text style={s.section}>Payment schedule</Text>{milestones.map((m,i)=><View style={s.totalRow} wrap={false} key={i}><Text>{m.label} ({m.pct}%)</Text><Text>{money(m.amount)}</Text></View>)}</View>:null}
      {invoice&&!paid&&(bank.accountNumber||bank.upiId||cleanLine(fields.invoicePaymentInstructions)||docs.invoicePaymentInstructions)?<View style={s.pay} wrap={false}>
        <View style={{flex:1}}><Text style={s.section}>Payment details</Text>{bank.accountName?<Text>{bank.accountName}</Text>:null}{bank.bank?<Text>{bank.bank}</Text>:null}{bank.accountNumber?<Text>Account: {bank.accountNumber}</Text>:null}{bank.ifsc?<Text>IFSC: {bank.ifsc}</Text>:null}{bank.upiId?<Text>UPI: {bank.upiId}</Text>:null}{cleanLine(fields.invoicePaymentInstructions)||docs.invoicePaymentInstructions?<Text style={s.note}>{cleanLine(fields.invoicePaymentInstructions)||docs.invoicePaymentInstructions}</Text>:null}</View>
        {localImage(bank.qrCodeDataUrl)?<Image src={bank.qrCodeDataUrl!} style={s.payCode}/>:null}
      </View>:null}
      {displayTerms.filter(v=>v?.trim()).length||cleanLine(fields.notes)||docs.invoiceNotes?<View style={s.sectionBlock}><Text style={s.section}>Notes &amp; terms</Text>
        {[cleanLine(fields.notes)||docs.invoiceNotes,...displayTerms].filter(Boolean).flatMap(v=>String(v).split('\n')).filter(v=>v.trim()).map((line,i)=><Text key={i} style={s.note}>{cleanLine(line)}</Text>)}</View>:null}
      {(sign||(company.signature&&(invoice?company.sigInvoice!==false:company.sigQuotation!==false)))?<View style={s.sig} wrap={false}>
        {localImage(company.signature)?<Image src={company.signature!} style={s.signature}/>:null}
        {sign?<><Text style={s.section}>Client signature</Text>{localImage(sign.signatureImage)?<Image src={sign.signatureImage!} style={s.signature}/>:<Text style={s.sigText}>{sign.signatureText||sign.clientName}</Text>}
        <Text>{sign.clientName} • {showDate(sign.signedAt)}</Text>{sign.verificationId?<Text style={s.note}>Verification ID: {sign.verificationId}</Text>:null}</>:null}
      </View>:null}</>:null}
      {footer}
    </Page>)}</Document>
}
