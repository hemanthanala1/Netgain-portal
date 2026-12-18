import { receive } from '@/lib/ads/unified/receive'
import type { NextRequest } from 'next/server'

export const dynamic = 'force-dynamic'
export const maxDuration = 60
export async function POST(request: NextRequest) {
  return receive(request, false)
}
