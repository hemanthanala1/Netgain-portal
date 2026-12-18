import { NextRequest, NextResponse } from 'next/server'
import { authenticateStaffRequest } from '@/lib/ads/server-guard'
import {
  deleteReportRecord,
  fetchReportById,
  setReportPublication
} from '@/lib/ads/report-store'

export const dynamic = 'force-dynamic'

export async function GET(
  request: NextRequest,
  { params: paramsPromise }: { params: Promise<{ id: string }> }
) {
  const params = await paramsPromise
  try {
    const { user, errorResponse } = await authenticateStaffRequest(request, 'ads:read')
    if (errorResponse) return errorResponse

    const reportId = params.id
    if (!reportId) {
      return NextResponse.json({ error: 'Report ID is required' }, { status: 400 })
    }

    const report = await fetchReportById(reportId)
    if (!report) {
      return NextResponse.json({ error: 'Report not found' }, { status: 404 })
    }

    return NextResponse.json(
      {
        success: true,
        report: request.nextUrl.searchParams.has('metadata') ? { ...report, parsed_data: undefined } : report
      },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate'
        }
      }
    )
  } catch (err: any) {
    console.error('[API Ads Report Detail Error]', err)
    return NextResponse.json(
      { error: err?.message || 'Failed to fetch report details' },
      { status: 500 }
    )
  }
}

export async function PATCH(
  request: NextRequest,
  { params: paramsPromise }: { params: Promise<{ id: string }> }
) {
  const params = await paramsPromise
  try {
    const { user, errorResponse } = await authenticateStaffRequest(request, 'ads:create')
    if (errorResponse) return errorResponse

    const reportId = params.id
    if (!reportId) {
      return NextResponse.json({ error: 'Report ID is required' }, { status: 400 })
    }

    const body = await request.json()
    const clientIp = request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || ''

    if (typeof body.published === 'boolean') {
      const updated = await setReportPublication(
        reportId,
        body.published,
        user || undefined,
        clientIp
      )
      if (!updated) {
        return NextResponse.json({ error: 'Report not found' }, { status: 404 })
      }
      if (body.published === true) {
        const clientTarget = (updated as any).client?.business || (updated as any).client?.name || (updated as any).client?.email
        if (clientTarget) {
          const { createClient } = await import('@supabase/supabase-js')
          let sUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
          if (sUrl && !sUrl.startsWith('http://') && !sUrl.startsWith('https://')) sUrl = `https://${sUrl}.supabase.co`
          const sKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''
          if (sUrl && sKey) {
            const adminDb = createClient(sUrl, sKey)
            await adminDb.from('client_notifications').insert({
              client_id: clientTarget,
              title: '📊 Performance Report Published',
              message: `"${updated.report_name}" is now live in your Reports showcase.`,
              type: 'report',
              is_read: false
            })
          }
        }
      }
      return NextResponse.json(
        { success: true, report: updated && { ...updated, parsed_data: undefined } },
        { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
      )
    }

    return NextResponse.json({ error: 'No valid update fields provided' }, { status: 400 })
  } catch (err: any) {
    console.error('[API Ads Report PATCH Error]', err)
    return NextResponse.json(
      { error: err?.message || 'Failed to update report' },
      { status: 500 }
    )
  }
}

export async function DELETE(
  request: NextRequest,
  { params: paramsPromise }: { params: Promise<{ id: string }> }
) {
  const params = await paramsPromise
  try {
    const { user, errorResponse } = await authenticateStaffRequest(request, 'ads:create')
    if (errorResponse) return errorResponse

    const reportId = params.id
    if (!reportId) {
      return NextResponse.json({ error: 'Report ID is required' }, { status: 400 })
    }

    const clientIp = request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || ''
    const ok = await deleteReportRecord(reportId, user || undefined, clientIp)

    if (!ok) {
      return NextResponse.json({ error: 'Report not found or already deleted' }, { status: 404 })
    }

    return NextResponse.json(
      { success: true, message: 'Report deleted successfully' },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
    )
  } catch (err: any) {
    console.error('[API Ads Report DELETE Error]', err)
    return NextResponse.json(
      { error: err?.message || 'Failed to delete report' },
      { status: 500 }
    )
  }
}
