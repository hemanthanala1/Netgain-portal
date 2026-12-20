import { NextRequest, NextResponse } from 'next/server'
import { validCronAuthorization } from '@/lib/meeting-webhook-auth'
import { dispatchPendingPushJobs } from '@/lib/push-dispatch'

export async function POST(request: NextRequest) {
  if (!validCronAuthorization(request.headers.get('authorization'), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  try {
    const result = await dispatchPendingPushJobs()
    if (!result.configured) {
      return NextResponse.json({ error: 'Push delivery is not configured; queue retained' }, { status: 503 })
    }
    return NextResponse.json({ claimed: result.claimed, sent: result.sent, failed: result.failed })
  } catch {
    return NextResponse.json({ error: 'Unable to process notification queue' }, { status: 503 })
  }
}
