import { inspectWorkbookSheets, parseExcelWorkbook } from './excel-parser'
import { ingestAdsReport, findHeaderRow, parseDelimitedText } from './parser'
import { bundleGoogleDatasets, parseGoogleDataset } from './google-report'
import type { AdPlatform, ParsedAdsReportData } from './types'
import { aggregateRows } from './aggregator'

const EXCEL = ['xlsx','xls','xlsm']
const MAX_BYTES = 50 * 1024 * 1024
export class ReportImportError extends Error {}

export async function parseReportImport(form: FormData, platform: AdPlatform) {
  const files = form.getAll('file').filter((f): f is File => typeof f !== 'string' && f.size > 0)
  if (!files.length) throw new ReportImportError('Choose at least one report file.')
  if (files.length > (platform==='google' ? 8 : 1)) throw new ReportImportError(platform==='google' ? 'Choose up to 8 Google Ads exports per report.' : 'Choose one Meta Ads export.')
  if (files.reduce((sum,f)=>sum+f.size,0)>MAX_BYTES) throw new ReportImportError('Combined export size exceeds 50 MB.')
  const requestedSheet = String(form.get('sheetName') || '')
  const inputs = []
  for (const file of files) {
    const ext = file.name.split('.').pop()?.toLowerCase() || ''
    if (![...EXCEL,'csv','tsv','txt'].includes(ext)) throw new ReportImportError(`${file.name}: upload CSV, TSV, TXT or Excel.`)
    const buffer = Buffer.from(await file.arrayBuffer())
    let rows: (string|number)[][], sheets: {name:string;rowCount:number}[] = [], activeSheet: string | undefined
    if (EXCEL.includes(ext)) {
      const inspection=inspectWorkbookSheets(buffer)
      sheets=inspection.sheets
      activeSheet=files.length===1 && requestedSheet ? requestedSheet : inspection.recommendedSheet
      const parsed=parseExcelWorkbook(buffer,activeSheet)
      activeSheet=parsed.sheetName
      rows=parsed.rows
    } else {
      const text=buffer[0]===0xff && buffer[1]===0xfe ? buffer.toString('utf16le') : buffer.toString('utf8')
      rows=parseDelimitedText(text)
    }
    if (rows.length<2) throw new ReportImportError(`${file.name}: no data rows found.`)
    inputs.push({file, buffer, rows, sheets, activeSheet})
  }
  try {
    let parsedData: ParsedAdsReportData
    if (platform==='google') {
      const datasets=inputs.map(i=>parseGoogleDataset(i.file.name,i.rows))
      parsedData=bundleGoogleDatasets(datasets)
    } else {
      const input=inputs[0]
      const header=findHeaderRow(input.rows)
      const result=ingestAdsReport(input.rows[header].map(String),input.rows.slice(header+1),{
        source:'file',name:input.file.name,sheetName:input.activeSheet,fileSize:input.file.size
      })
      if (!result.data) throw new Error(result.error || 'No valid Meta Ads rows found.')
      parsedData=result.data
    }
    const primary=parsedData.google?.datasets[parsedData.google.primaryIndex]
    const periodStart=primary?.periodStart || parsedData.dateList[0] || null
    const periodEnd=primary?.periodEnd || parsedData.rows.map(r=>r.dateEnd).filter(Boolean).sort().at(-1) || parsedData.dateList.at(-1) || null
    return {parsedData, inputs, periodStart, periodEnd, sheets:inputs.length===1 ? inputs[0].sheets : [], activeSheet:inputs.length===1 ? inputs[0].activeSheet : undefined}
  } catch(err) {
    throw new ReportImportError(err instanceof Error ? err.message : 'Cannot parse report.')
  }
}

export function reportSummary(data: ParsedAdsReportData) {
  const a=aggregateRows(data.rows,data.has)
  const h=data.has
  return {spend:h.spend?a.spend:null, impressions:h.impr?a.impr:null, reach:h.reach?a.reach:null,
    clicks:a.clicks, ctr:a.ctr, cpc:a.cpc,cpm:a.cpm,lpv:h.lpv?a.lpv:null,leads:h.leads?a.leads:null,cpl:a.cpl,
    results:h.results?a.results:null,cpr:a.cpr,purchases:h.purchases?a.purchases:null,cpp:a.cpp,
    revenue:h.revenue?a.revenue:null,roas:a.roas,rowCount:data.rows.length,
    sourceCount:data.google?.datasets.length || 1,
    conversions:data.google && h.results?a.results:null}
}

// Keep the existing one-record/one-private-object lifecycle. A multi-file upload is
// stored as a ZIP of the original bytes, not as misleading concatenated CSVs.
function crc32(buffer: Buffer) {
  let crc=0xffffffff
  for (const b of buffer) {
    crc ^= b
    for(let i=0;i<8;i++) crc=(crc>>>1)^((crc&1)?0xedb88320:0)
  }
  return (crc^0xffffffff)>>>0
}
export function archiveOriginals(inputs: {file:File; buffer:Buffer}[]) {
  if (inputs.length===1) return {buffer:inputs[0].buffer,name:inputs[0].file.name,mime:inputs[0].file.type || 'application/octet-stream'}
  const parts:Buffer[] = [], central:Buffer[] = []
  let offset=0, centralSize=0
  inputs.forEach(({file,buffer},i)=>{
    const name=Buffer.from(`${String(i+1).padStart(2,'0')}-${file.name.replace(/[^a-zA-Z0-9._ -]/g,'_')}`)
    const crc=crc32(buffer), local=Buffer.alloc(30), directory=Buffer.alloc(46)
    local.writeUInt32LE(0x04034b50,0); local.writeUInt16LE(20,4); local.writeUInt32LE(crc,14)
    local.writeUInt32LE(buffer.length,18); local.writeUInt32LE(buffer.length,22);local.writeUInt16LE(name.length,26)
    directory.writeUInt32LE(0x02014b50,0);directory.writeUInt16LE(20,4);directory.writeUInt16LE(20,6)
    directory.writeUInt32LE(crc,16);directory.writeUInt32LE(buffer.length,20);directory.writeUInt32LE(buffer.length,24)
    directory.writeUInt16LE(name.length,28);directory.writeUInt32LE(offset,42)
    parts.push(local,name,buffer);central.push(directory,name); offset+=local.length+name.length+buffer.length;centralSize+=directory.length+name.length
  })
  const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(inputs.length,8);end.writeUInt16LE(inputs.length,10)
  end.writeUInt32LE(centralSize,12);end.writeUInt32LE(offset,16)
  return {buffer:Buffer.concat([...parts,...central,end]),name:'google-ads-originals.zip',mime:'application/zip'}
}
