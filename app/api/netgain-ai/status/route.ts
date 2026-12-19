import { NextRequest, NextResponse } from 'next/server'
import { aiEnabled, aiError, getAiConfig, privateHeaders, requireAiStaff } from '@/lib/netgain-ai/server'

export async function GET(request: NextRequest) {
  const auth = await requireAiStaff(request)
  if (auth.error) return auth.error
  if (!aiEnabled()) return NextResponse.json({ enabled: false, configured: false }, { headers: privateHeaders })
  try {
    const config = await getAiConfig(auth.db)
    return NextResponse.json({ enabled: true, configured: Boolean(config), provider: config?.gateway.provider, model: config?.gateway.model }, { headers: privateHeaders })
  } catch { return aiError('AI settings are temporarily unavailable.', 503) }
}
