import { NextRequest, NextResponse } from 'next/server'
import { aiError, privateHeaders, smallJson } from '@/lib/netgain-ai/server'
import { obviousSecret } from '@/lib/netgain-ai/registry'
import { requireProspectStaff } from '@/lib/netgain-ai/prospect-access'
import { createProspectProposal, isProposalId, listProspectProposals, normalizeProspectPayload } from '@/lib/netgain-ai/proposals'

export async function GET(request: NextRequest) {
  const auth = await requireProspectStaff(request)
  if (auth.error) return auth.error
  try {
    const proposals = await listProspectProposals(auth.db, auth.actor.id)
    return NextResponse.json({ proposals }, { headers: privateHeaders })
  } catch { return aiError('Prospect proposals are unavailable. Try again.', 503) }
}

export async function POST(request: NextRequest) {
  const auth = await requireProspectStaff(request)
  if (auth.error) return auth.error
  const body = await smallJson(request)
  if (!body || Object.keys(body).sort().join(',') !== 'payload,requestId' || !isProposalId(body.requestId)) {
    return aiError('Enter the prospect details to review.', 400)
  }
  const payload = normalizeProspectPayload(body.payload)
  if (!payload) return aiError('Enter a valid name and email within the field limits.', 400)
  if (Object.values(payload).some(value => typeof value === 'string' && obviousSecret(value))) {
    return aiError('Remove any credentials before saving the draft.', 400)
  }
  try {
    const result = await createProspectProposal(auth.db, auth.actor.id, body.requestId, payload)
    if (!result) return aiError('This request already exists with different details. Start a new draft.', 409)
    return NextResponse.json(result, { status: result.replayed ? 200 : 201, headers: privateHeaders })
  } catch { return aiError('The private draft could not be saved. Retry the same request.', 503) }
}
