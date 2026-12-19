import { NextRequest, NextResponse } from 'next/server'
import { aiEnabled, aiError, privateHeaders, requireAiStaff, smallJson } from '@/lib/netgain-ai/server'
import { isConversationId, patchConversation, readConversation, StorageError } from '@/lib/netgain-ai/storage'

type Context = { params: Promise<{ id: string }> }

export async function GET(request: NextRequest, context: Context) {
  const auth = await requireAiStaff(request)
  if (auth.error) return auth.error
  if (!aiEnabled()) return aiError('Netgain AI is not enabled here.', 503)
  const { id } = await context.params
  if (!isConversationId(id)) return aiError('Conversation not found.', 404)
  try {
    const data = await readConversation(auth.db, auth.actor.id, id)
    return data ? NextResponse.json(data, { headers: privateHeaders }) : aiError('Conversation not found.', 404)
  } catch { return aiError('Conversation is temporarily unavailable.', 503) }
}

export async function PATCH(request: NextRequest, context: Context) {
  const auth = await requireAiStaff(request)
  if (auth.error) return auth.error
  if (!aiEnabled()) return aiError('Netgain AI is not enabled here.', 503)
  const { id } = await context.params
  if (!isConversationId(id)) return aiError('Conversation not found.', 404)
  const patch = await smallJson(request)
  if (!patch || !Object.keys(patch).length || Object.keys(patch).some(key => key !== 'title' && key !== 'archive')
    || ('title' in patch && (typeof patch.title !== 'string' || !patch.title.trim() || patch.title.length > 100))
    || ('archive' in patch && patch.archive !== true)) return aiError('Invalid conversation changes.', 400)
  try {
    const conversation = await patchConversation(auth.db, auth.actor.id, id, {
      ...(typeof patch.title === 'string' ? { title: patch.title } : {}),
      ...(patch.archive === true ? { archive: true as const } : {}),
    })
    return conversation ? NextResponse.json({ conversation }, { headers: privateHeaders }) : aiError('Conversation not found.', 404)
  } catch (error) { return aiError('Could not update the conversation.', error instanceof StorageError && error.code === 'invalid_input' ? 400 : 503) }
}
