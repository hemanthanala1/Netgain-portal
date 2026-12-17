import { NextRequest, NextResponse } from 'next/server'
import { authenticateStaffRequest } from '@/lib/ads/server-guard'
import { parseReportImport, archiveOriginals, reportSummary, ReportImportError } from '@/lib/ads/import-report'
import { uploadReportFile, deleteReportFile } from '@/lib/ads/storage'
import { createReportRecord, replaceReportRecord, fetchReportById } from '@/lib/ads/report-store'
import type { AdsReportRecord } from '@/lib/ads/types'
import { randomUUID } from 'node:crypto'

export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  let uploadedPath: string | null = null
  try {
    const { user, errorResponse } = await authenticateStaffRequest(request, 'ads')
    if (errorResponse) return errorResponse
    const form = await request.formData()
    const platform = form.get('platform') || 'meta'
    const clientId = String(form.get('clientId') || '').trim()
    const reportName = String(form.get('reportName') || '').trim()
    const replaceReportId = String(form.get('replaceReportId') || '')
    const publishDirectly = form.get('publishDirectly') === 'true'
    if (platform !== 'meta' && platform !== 'google') return NextResponse.json({error:'Invalid platform.'},{status:400})
    if (!clientId || !/^[a-zA-Z0-9_-]+$/.test(clientId) || !reportName) return NextResponse.json({error:'Select a valid client and enter a report title.'},{status:400})
    if (replaceReportId) {
      const existing=await fetchReportById(replaceReportId)
      if (!existing || existing.client_id!==clientId) return NextResponse.json({error:'Replacement must belong to the original client.'},{status:400})
    }
    const {parsedData,inputs,periodStart,periodEnd}=await parseReportImport(form,platform)
    const start=String(form.get('periodStart') || periodStart || '') || null
    const end=String(form.get('periodEnd') || periodEnd || '') || null
    if ((start && !/^\d{4}-\d{2}-\d{2}$/.test(start)) || (end && !/^\d{4}-\d{2}-\d{2}$/.test(end)) || (start && end && start>end)) return NextResponse.json({error:'Invalid reporting date range.'},{status:400})
    const archive=archiveOriginals(inputs)
    const storagePath=`${clientId}/${randomUUID()}_${archive.name.replace(/[^a-zA-Z0-9.-]/g,'_')}`
    const upload=await uploadReportFile(storagePath,archive.buffer,archive.mime)
    if (!upload.success) return NextResponse.json({error:`Storage failure: ${upload.error || 'Unable to store files.'}`},{status:500})
    uploadedPath=storagePath
    const record:Omit<AdsReportRecord,'id'|'created_at'|'updated_at'>={
      client_id:clientId,report_name:reportName,platform,period_start:start,period_end:end,status:'active',
      published_to_client:publishDirectly,published_at:publishDirectly?new Date().toISOString():null,
      published_by:publishDirectly?user?.email || 'admin':null,file_name:archive.name,file_size_bytes:archive.buffer.length,
      file_mime_type:archive.mime,storage_bucket:'ads-reports',storage_path:storagePath,currency:parsedData.currency,
      summary_metrics:reportSummary(parsedData),dimensions:parsedData.dim,parsed_data:parsedData,created_by:user?.email || 'admin'
    }
    const ip=request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || ''
    const report=replaceReportId?await replaceReportRecord(replaceReportId,record,user || undefined,ip):await createReportRecord(record,user || undefined,ip)
    uploadedPath=null
    return NextResponse.json({success:true,report})
  } catch(err) {
    if(uploadedPath) await deleteReportFile(uploadedPath)
    console.error('[API Ads Upload Error]',err)
    return NextResponse.json({error:err instanceof Error?err.message:'Unable to save report.'},{status:err instanceof ReportImportError?400:500})
  }
}
