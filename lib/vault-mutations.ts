type VaultIdentity = { type: string; id: string }
export const vaultDocKey = (doc: VaultIdentity) => JSON.stringify([doc.type, String(doc.id)])

export async function confirmVaultMutations<T extends VaultIdentity>(
  selected: readonly T[],
  apply: (type: T['type'], ids: string[]) => Promise<readonly { id: string | number }[]>,
) {
  const byType = new Map<T['type'], Set<string>>()
  for (const { type, id } of selected) {
    const ids = byType.get(type) ?? new Set<string>()
    ids.add(String(id))
    byType.set(type, ids)
  }

  const confirmed = new Set<string>()
  for (const [type, ids] of byType) {
    try {
      for (const row of await apply(type, [...ids])) {
        if (ids.has(String(row.id))) confirmed.add(vaultDocKey({ type, id: String(row.id) }))
      }
    } catch {
      // Leave unconfirmed rows in place, including after a partial batch failure.
    }
  }
  return confirmed
}
