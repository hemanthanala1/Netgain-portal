import { NextRequest, NextResponse } from 'next/server'
import { aiEnabled, aiError, privateHeaders, requireAiStaff } from '@/lib/netgain-ai/server'
import { listConversations } from '@/lib/netgain-ai/storage'

export async function GET(request: NextRequest) {
  const auth = await requireAiStaff(request)
  if (auth.error) return auth.error
  if (!aiEnabled()) return aiError('Netgain AI is not enabled here.', 503)
  try {
    const conversations = await listConversations(auth.db, auth.actor.id)
    return NextResponse.json({ conversations }, { headers: privateHeaders })
  } catch { return aiError('Conversations are temporarily unavailable.', 503) }
}
