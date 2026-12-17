import { NextRequest, NextResponse } from 'next/server'
import { authenticateStaffRequest } from '@/lib/ads/server-guard'
import { parseReportImport, reportSummary, ReportImportError } from '@/lib/ads/import-report'
import { getEfficiencyMetric } from '@/lib/ads/aggregator'

export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  try {
    const { errorResponse } = await authenticateStaffRequest(request, 'ads')
    if (errorResponse) return errorResponse
    const form = await request.formData()
    const platform = form.get('platform') || 'meta'
    if (platform !== 'meta' && platform !== 'google') return NextResponse.json({error:'Invalid platform.'},{status:400})
    const {parsedData, inputs, sheets, activeSheet, periodStart, periodEnd} = await parseReportImport(form,platform)
    return NextResponse.json({
      success:true, fileName:inputs[0].file.name, fileSize:inputs.reduce((s,i)=>s+i.file.size,0), sheets, activeSheet,
      detectedHeaders:parsedData.headers, mappedFieldCount:Object.keys(parsedData.map).length,
      rowCount:parsedData.rows.length, periodStart,periodEnd,currency:parsedData.currency,
      summary:reportSummary(parsedData), efficiencyMetric:getEfficiencyMetric(parsedData.has),
      dimensions:parsedData.dim,measures:parsedData.has,previewRows:parsedData.rows.slice(0,10),
      sources:parsedData.google?.datasets.map((d,i)=>({name:d.name,kind:d.kind,rows:d.rows.length,primary:i===parsedData.google?.primaryIndex})),
      warnings:parsedData.google?.warnings
    })
  } catch(err) {
    console.error('[API Ads Parse Preview Error]',err)
    return NextResponse.json({error:err instanceof Error?err.message:'Unable to preview report.'},{status:err instanceof ReportImportError?400:500})
  }
}
