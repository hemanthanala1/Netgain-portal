// Only keep bytes in this tab. The server must re-authorize every reuse.
const entries = new Map<string, { blob: Blob; tag: string }>()
let epoch = 0
export function clearDocumentSession() {
  entries.clear()
  epoch++
}

export async function fetchDocumentPdf(input: string, init: RequestInit = {}) {
  const url = new URL(input, window.location.origin)
  url.searchParams.delete('v')
  const key = new URL(url)
  key.searchParams.delete('download')
  const cached = entries.get(key.href)
  const headers = new Headers(init.headers)
  if (cached) headers.set('If-None-Match',cached.tag)
  const generation = epoch
  const response = await fetch(url,{...init,headers,cache:'no-store'})
  if (generation !== epoch) throw new Error('Document session changed')
  if (cached && response.status === 304) return new Response(cached.blob)
  if (!response.ok) {
    entries.delete(key.href)
    return response
  }
  const tag = response.headers.get('etag')
  if (!tag || !response.headers.get('content-type')?.startsWith('application/pdf')) return response
  const blob = await response.blob()
  if (generation !== epoch) throw new Error('Document session changed')
  entries.delete(key.href)
  if (blob.size && blob.size <= 4194304) {
    while (entries.size >= 10) entries.delete(entries.keys().next().value!)
    entries.set(key.href,{blob,tag})
  }
  return new Response(blob)
}

export function clientPdfUrl(doc:{id:string;type:string;token?:string|null}) {
  const query = doc.token ? new URLSearchParams({token:doc.token}) : new URLSearchParams({id:doc.id,type:doc.type})
  return '/api/document-pdf?' + query
}
