import type { SupabaseClient } from '@supabase/supabase-js'
import { requireSavedRow } from './confirmed-write'

// Never resolve ownership using an email, contact name or business name from the UI.
export async function saveProjectNotification(db: SupabaseClient, projectId: string, title: string, message: string, type = 'project') {
  const { data, error } = await db.from('projects').select('client_id').eq('id', projectId).maybeSingle()
  if (error) throw error
  if (!data?.client_id) throw new Error('Link this project to a client before sending notifications.')

  const clientId = String(data.client_id)
  requireSavedRow(await db.from('client_notifications').insert({
    client_id: clientId, project_id: projectId, title, message, type, is_read: false,
  }).select('id').maybeSingle())
  return clientId
}
