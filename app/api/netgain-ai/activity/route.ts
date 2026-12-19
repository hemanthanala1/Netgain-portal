import { NextRequest, NextResponse } from 'next/server'
import { aiEnabled, aiError, privateHeaders, requireAiStaff } from '@/lib/netgain-ai/server'
export async function GET(request: NextRequest) {
  const auth = await requireAiStaff(request)
  if (auth.error) return auth.error
  if (!aiEnabled()) return aiError('Netgain AI is not enabled here.', 503)
  const { data, error } = await auth.db.from('netgain_ai_execution_events')
    .select('provider,model,status,input_tokens,output_tokens,total_tokens,created_at')
    .eq('owner_id', auth.actor.id).order('created_at', { ascending: false }).limit(40)
  if (error) return aiError('Activity is temporarily unavailable.', 503)
  return NextResponse.json({ events: data ?? [] }, { headers: privateHeaders })
}
