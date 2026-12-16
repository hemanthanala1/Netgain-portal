import type { SupabaseClient } from '@supabase/supabase-js'

type ReadSnapshot = { id: string; updated_at: string; unread_count: number }

// Match the exact version of the conversation read before fetching its messages.
export function acknowledgeWhatsAppSnapshot(client: SupabaseClient, snapshot: ReadSnapshot) {
  return client.from('whatsapp_conversations')
    .update({ unread_count: 0 })
    .eq('id', snapshot.id)
    .eq('updated_at', snapshot.updated_at)
    .eq('unread_count', snapshot.unread_count)
    .select('id, unread_count, updated_at')
    .maybeSingle()
}
