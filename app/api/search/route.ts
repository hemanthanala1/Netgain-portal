import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { authenticateStaffRequest, supabaseEndpoint } from '@/lib/ads/server-guard'
import { SEARCH_LIMIT, searchPattern, sourcesForPermissions, type SearchItem } from '@/lib/global-search'

const headers = { 'Cache-Control': 'private, no-store' }

export async function GET(request: NextRequest) {
  const { user, accessToken, errorResponse } = await authenticateStaffRequest(request, null)
  if (!user || !accessToken) {
    return NextResponse.json({ error: 'Staff sign-in required' }, { status: errorResponse?.status ?? 401, headers })
  }
  const q = request.nextUrl.searchParams.get('q')?.trim() || ''
  if (q.length > SEARCH_LIMIT) return NextResponse.json({ error: 'Search term is too long' }, { status: 400, headers })
  if (q.length < 2) return NextResponse.json({ success: true, results: {} }, { headers })

  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!supabaseEndpoint || !anonKey) {
    return NextResponse.json({ error: 'Search is unavailable' }, { status: 503, headers })
  }
  const client = createClient(supabaseEndpoint, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: 'Bearer ' + accessToken } },
  })

  try {
    const results: Record<string, SearchItem[]> = {}
    let failures = 0
    const sources = sourcesForPermissions(user.permissions)
    const groups = await Promise.all(sources.map(async source => {
      const columns = ['id', ...source.fields, ...(source.extraFields ?? [])].join(',')
      const matches = await Promise.all(source.fields.map(field => {
        let lookup = client.from(source.table).select(columns)
        if (source.supportOnly) lookup = lookup.eq('type', 'support').neq('client_id', 'admin')
        return lookup.ilike(field, searchPattern(q)).limit(5)
      }))
      const group = new Map<string, SearchItem>()
      if (matches.some(match => match.error)) failures++
      for (const match of matches) {
        if (match.error) continue
        for (const item of match.data ?? []) {
          const row = item as unknown as Record<string, unknown>
          const id = String(row.id)
          if (!group.has(id) && group.size < 5) group.set(id, { id, ...source.format(row) })
        }
      }
      return group
    }))
    groups.forEach((group, i) => {
      if (group.size) results[sources[i].category] = [...group.values()]
    })
    if (sources.length > 0 && failures === sources.length && !Object.keys(results).length) {
      return NextResponse.json({ error: 'Search is temporarily unavailable' }, { status: 503, headers })
    }
    return NextResponse.json({ success: true, results, partial: failures > 0 }, { headers })
  } catch {
    return NextResponse.json({ error: 'Search is temporarily unavailable' }, { status: 503, headers })
  }
}
