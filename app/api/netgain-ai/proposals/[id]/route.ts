import { NextRequest, NextResponse } from 'next/server'
import { aiError, privateHeaders, smallJson } from '@/lib/netgain-ai/server'
import { isProposalId, readProspectProposal, resolveProspectProposal } from '@/lib/netgain-ai/proposals'
import { prospectEmailExists, requireProspectStaff } from '@/lib/netgain-ai/prospect-access'

type Context = { params: Promise<{ id: string }> }

export async function PATCH(request: NextRequest, context: Context) {
  const auth = await requireProspectStaff(request)
  if (auth.error) return auth.error
  const { id } = await context.params
  const body = await smallJson(request)
  if (!isProposalId(id) || !body || Object.keys(body).sort().join(',') !== 'decision,revision'
    || !isProposalId(body.revision) || (body.decision !== 'approve' && body.decision !== 'reject')) {
    return aiError('Review the exact proposal and choose Approve or Reject.', 400)
  }
  try {
    const proposal = await readProspectProposal(auth.db, auth.actor.id, id)
    if (!proposal) return aiError('Proposal not found.', 404)
    if (proposal.revision !== body.revision) return aiError('The proposal has changed. Refresh before deciding.', 409)
    if (proposal.status === 'pending' && body.decision === 'approve' && Date.parse(proposal.expires_at) > Date.now()
      && await prospectEmailExists(auth.accessToken, proposal.payload.email)) {
      return aiError('A CRM record already uses that email. Review the existing prospect before approving.', 409)
    }
    // Use the stored revision and payload. The database enforces the transition and its expiry atomically.
    const result = await resolveProspectProposal(auth.db, auth.actor.id, id, body.revision, body.decision)
    if (!result) return aiError('This proposal was already resolved or is no longer available.', 409)
    return NextResponse.json(result, { headers: privateHeaders })
  } catch { return aiError('The decision could not be verified. Retry the same decision.', 503) }
}
