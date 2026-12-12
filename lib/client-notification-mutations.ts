export async function markClientNotificationsRead(ids: readonly string[], onConfirmed: (ids: string[]) => void) {
  const unique = [...new Set(ids)]
  for (let offset = 0; offset < unique.length; offset += 500) {
    const batch = unique.slice(offset, offset + 500)
    const response = await fetch('/api/client/notifications', {
      method: 'PATCH',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: batch }),
    })
    if (!response.ok) throw new Error('Notifications could not be updated.')
    const data = await response.json()
    const ids = new Set(Array.isArray(data?.confirmedIds) ? data.confirmedIds : [])
    const confirmed = batch.filter(id => ids.has(id))
    if (confirmed.length > 0) onConfirmed(confirmed)
    if (confirmed.length !== batch.length) throw new Error('Some notifications could not be updated.')
  }
}
