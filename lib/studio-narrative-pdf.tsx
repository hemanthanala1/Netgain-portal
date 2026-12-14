import React from 'react'
import {Document,Page,View,Text,StyleSheet,Image} from '@react-pdf/renderer'
import type { PdfPayload } from './pdf-template'
import {guideNarrativeSections} from './document-templates/narrative-layout'

const text=(v:unknown)=>typeof v==='string'?v.trim():''
const date=(v:unknown)=>{
  if(!text(v))return ''
  const d=new Date(text(v))
  return Number.isNaN(d.getTime())?text(v):d.toLocaleDateString('en-IN',{dateStyle:'medium',timeZone:'Asia/Kolkata'})
}
const imageData=(v:unknown)=>typeof v==='string'&&/^data:image\/(png|jpe?g);base64,/i.test(v)
export function StudioNarrativePdf({payload}:{payload:PdfPayload}) {
  const sow=payload.docType==='SOW',kind=sow?'SOW':'Agreement'
  const f=payload.templateFields??{}, company=payload.companySettings??{}, party=payload.clientInfo??{}
  const paper=payload.templateId?.includes('-print-v2'), accent=paper?'#222222':'#285747', tint=paper?'#f4f4f4':'#eef5f1'
  const title=sow?'Scope of Work':text(f.agreementType)||'Service Agreement'
  const issuer=company.name||'Netgain Studio', client=payload.companyName||payload.clientName||'Client', ref=payload.docNumber||'Draft'
  const sections=guideNarrativeSections(kind,f,payload.items,payload.docsSettings?.customTerms)
  const signature=payload.signatureDetails
  const status=String(payload.status||f.status||'draft').toLowerCase()
  const draft=status==='draft'&&f.isPublished!==true
  const dateItems=(sow?[
    ['Issued',date(payload.date)],['Start',date(f.startDate)],['Target completion',date(f.endDate)]
  ]:[['Issued',date(payload.date)],['Effective',date(f.effectiveDate)],['End date',date(f.endDate)]]).filter(([,value])=>value)
  const refs=[['Quotation',text(f.quotationRef)],['Scope of Work',text(f.sowRef)]].filter(([,value])=>value)
  const s=StyleSheet.create({
    page:{paddingHorizontal:45,paddingTop:83,paddingBottom:44,fontFamily:'NotoSans',fontSize:10,color:'#172622',lineHeight:1.35,backgroundColor:'#fff'},
    mast:{position:'absolute',top:30,left:45,right:45,flexDirection:'row',justifyContent:'space-between',paddingBottom:9,borderBottomWidth:1,borderBottomColor:accent},
    brand:{fontSize:16,fontWeight:'bold',color:accent,marginBottom:4}, logo:{width:100,height:26,objectFit:'contain'},
    topTitle:{fontSize:23,fontWeight:'bold',lineHeight:1.1,marginBottom:6,textAlign:'right',maxWidth:320},
    meta:{fontSize:8,color:'#4b5a55',letterSpacing:.28}, ref:{textAlign:'right',fontSize:8,marginTop:2,color:'#4b5a55'},
    overview:{backgroundColor:tint,padding:10,marginBottom:12}, project:{fontSize:14,fontWeight:'bold',marginBottom:5},
    pair:{flexDirection:'row',gap:10}, field:{flex:1,paddingRight:10},
    value:{fontSize:10,fontWeight:'bold',marginTop:2}, detail:{fontSize:9,marginTop:1,color:'#34453e'},
    part:{flexDirection:'row',gap:15,marginBottom:10},
    section:{marginTop:7,marginBottom:1}, heading:{fontWeight:'bold',fontSize:11,color:accent,marginBottom:4},
    body:{fontSize:10,color:'#263931',marginBottom:4},
    sign:{marginTop:11,borderTopWidth:1,borderTopColor:'#d9e0dc',paddingTop:8},
    sigImg:{width:138,height:40,objectFit:'contain'}, script:{fontSize:19,fontFamily:'DancingScript'},
    footer:{position:'absolute',left:45,right:45,bottom:21,borderTopWidth:1,borderTopColor:'#d9e0dc',paddingTop:5,flexDirection:'row',justifyContent:'space-between',fontSize:8,color:'#4b5a55'},
  })
  const supplierSig=sow?company.sigSow!==false:company.sigAgreement!==false
  return <Document title={`${title} ${ref}`} author={issuer}>
    <Page size="A4" style={s.page}>
      <View style={s.mast} fixed><View>{imageData(company.logo)?<Image style={s.logo} src={company.logo!}/>:<Text style={s.brand}>{issuer}</Text>}
        <Text style={s.meta}>{company.email||company.website||''}</Text></View>
        <View><Text style={s.topTitle}>{title}</Text><Text style={s.ref}>{ref}{draft?' · DRAFT':''}</Text></View></View>
      <View style={s.overview} wrap={false}>
        {sow&&payload.projectTitle?<Text style={s.project}>{payload.projectTitle}</Text>:null}
        {dateItems.length?<View style={s.pair}>{dateItems.map(([label,value])=><View key={label} style={s.field}><Text style={s.meta}>{label.toUpperCase()}</Text><Text style={s.value}>{value}</Text></View>)}</View>:null}
        {sow&&text(f.timeline)?<Text style={s.detail}>Timeline: {text(f.timeline)}</Text>:null}
        {!sow&&text(f.duration)?<Text style={s.detail}>Term: {text(f.duration)}</Text>:null}
        {refs.map(([label,value])=><Text key={label} style={s.detail}>{label}: {value}</Text>)}
        {(payload.grandTotal??0)>0?<Text style={s.detail}>Engagement value: ₹{Number(payload.grandTotal).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2})}</Text>:null}
      </View>
      <View style={s.part}>
        <View style={s.field}><Text style={s.meta}>{sow?'PREPARED BY':'SERVICE PROVIDER'}</Text><Text style={s.value}>{issuer}</Text>{company.address?<Text style={s.detail}>{company.address}</Text>:null}</View>
        <View style={s.field}><Text style={s.meta}>{sow?'PREPARED FOR':'CLIENT'}</Text><Text style={s.value}>{client}</Text>{payload.clientName&&payload.clientName!==client?<Text style={s.detail}>{payload.clientName}</Text>:null}{party.address?<Text style={s.detail}>{party.address}</Text>:null}{party.email?<Text style={s.detail}>{party.email}</Text>:null}</View>
      </View>
      {sections.map((section,index)=><View key={section.title} style={s.section}>
        <Text style={s.heading} minPresenceAhead={30}>{sow?'':`${index+1}. `}{section.title}</Text>
        {section.lines.map((line,i)=><Text key={i} style={s.body} orphans={2} widows={2}>{line}</Text>)}
      </View>)}
      <View style={s.sign} wrap={false}><Text style={s.heading}>{sow?'Acknowledgement':'Signatures'}</Text><View style={s.pair}>
        <View style={s.field}><Text style={s.meta}>FOR {issuer.toUpperCase()}</Text>
        {supplierSig&&imageData(company.signature)?<Image style={s.sigImg} src={company.signature!}/>:<Text style={s.detail}>Authorised signatory: __________________</Text>}
        {payload.founderSettings?.name?<Text style={s.detail}>{payload.founderSettings.name}</Text>:null}</View>
        <View style={s.field}><Text style={s.meta}>FOR {client.toUpperCase()}</Text>
        {signature?(<>{imageData(signature.signatureImage)?<Image style={s.sigImg} src={signature.signatureImage!}/>:<Text style={s.script}>{signature.signatureText||signature.clientName}</Text>}
        <Text style={s.detail}>{signature.clientName} · {date(signature.signedAt)}</Text>
        {signature.verificationId?<Text style={s.detail}>Verification: {signature.verificationId}</Text>:null}</>):<Text style={s.detail}>Authorised signatory: __________________</Text>}</View>
      </View></View>
      <View style={s.footer} fixed><Text>{issuer}</Text><Text render={({pageNumber,totalPages})=>`${ref} · ${pageNumber}/${totalPages}`}/></View>
    </Page>
  </Document>
}
