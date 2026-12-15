import { fetchDocumentPdf } from './document-pdf-session'
import { supabase } from '@/lib/supabase'
export async function fetchStaffPdf(input: string, init: RequestInit) {
  const token = (await supabase.auth.getSession()).data.session?.access_token
  const headers = new Headers(init.headers)
  if (token) headers.set('Authorization', `Bearer ${token}`)
  if (input.startsWith('/api/document-pdf?')) return fetchDocumentPdf(input, { ...init, headers })
  return fetch(input, { ...init, headers })
}
