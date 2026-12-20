import { NextRequest, NextResponse } from 'next/server'
import { authenticateStaffRequest, supabaseAdmin } from '@/lib/ads/server-guard'
import { serverHasPermission } from '@/lib/server-permissions'
import { isMaskedValue, loadLatestCompanySettings } from '@/lib/settings-security'
import { decrypt } from '@/lib/crypto-helper'
import { checkStudioModel, isStudioProvider, studioDraftModel, studioKeyFields, studioProviders } from '@/lib/ai-studio-provider'

const headers = { 'Cache-Control': 'private, no-store' }
const error = (message: string, status: number) => NextResponse.json({error:message},{status,headers})

async function access(request: NextRequest) {
  const auth = await authenticateStaffRequest(request, null)
  if (!auth.user || !supabaseAdmin) return { error: error('Staff sign-in required.', auth.errorResponse?.status || 401) } as const
  const { user } = auth
  const mayTest=serverHasPermission(user.permissions,'settings','manage')
  if (!mayTest && !serverHasPermission(user.permissions,'settings','read') && !serverHasPermission(user.permissions,'ai_providers','read')) {
    return { error: error('AI Providers access required.',403) } as const
  }
  const client = await supabaseAdmin.from('client_accounts').select('id').eq('auth_user_id',user.id).limit(1)
  if (client.error) return { error: error('Could not verify access.',503) } as const
  if (client.data?.length) return { error: error('AI Providers is staff only.',403) } as const
  return {mayTest} as const
}

export async function GET(request: NextRequest) {
  try {
    const auth=await access(request)
    if (auth.error) return auth.error
    const settings=await loadLatestCompanySettings(supabaseAdmin)
    if (settings.error) return error('Could not verify provider settings.',503)
    const ai=settings.data?.ai || {}
    return NextResponse.json({
      providers:studioProviders.map(id=>({id, model:studioDraftModel(id), saved:typeof ai[studioKeyFields[id]]==='string' && !!ai[studioKeyFields[id]] && !isMaskedValue(ai[studioKeyFields[id]]), isDefault:ai.defaultProvider===id})),
      mayTest:auth.mayTest,
    },{headers})
  } catch { return error('Could not verify provider settings.',503) }
}

export async function POST(request: NextRequest) {
  try {
    const auth=await access(request)
    if (auth.error) return auth.error
    if (!auth.mayTest) return error('Workspace settings management permission is required.',403)
    const provider=request.nextUrl.searchParams.get('provider')
    if (!isStudioProvider(provider)) return error('Choose a supported AI provider.',400)
    const settings=await loadLatestCompanySettings(supabaseAdmin)
    if (settings.error) return error('Could not verify provider settings.',503)
    const stored=settings.data?.ai?.[studioKeyFields[provider]]
    if (typeof stored!=='string' || !stored || isMaskedValue(stored)) return error('Save an API key in AI Engine before testing.',409)
    const key=decrypt(stored)
    if (!key) return error('Re-enter and save the provider key before testing.',409)
    const result=await checkStudioModel(provider,key)
    return NextResponse.json({result,model:studioDraftModel(provider)},{headers})
  } catch { return error('The provider could not be checked.',503) }
}
