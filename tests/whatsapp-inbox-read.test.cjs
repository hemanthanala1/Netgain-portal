const { test } = require('node:test')
const assert = require('node:assert/strict')
const { acknowledgeWhatsAppSnapshot } = require('../lib/whatsapp-read-receipt.ts')

test('a loaded thread clears only its observed unread snapshot', async () => {
  const loaded = { id: 'synthetic-thread', updated_at: '2026-12-16T17:00:00Z', unread_count: 2 }
  let current = { ...loaded }
  const client = {
    from(table) {
      assert.equal(table, 'whatsapp_conversations')
      const filters = new Map()
      let changes
      return {
        update(patch) { changes = patch; return this },
        eq(k, val) { filters.set(k, val); return this },
        select() { return this },
        async maybeSingle() {
          if ([...filters].some(([k,v]) => current[k] !== v)) return { data: null, error: null }
          current = { ...current, ...changes }
          return { data: current, error: null }
        },
      }
    },
  }
  assert.equal((await acknowledgeWhatsAppSnapshot(client, loaded)).data.unread_count, 0)
  current = { ...loaded, unread_count: 3, updated_at: '2026-12-16T17:00:01Z' }
  assert.equal((await acknowledgeWhatsAppSnapshot(client, loaded)).data, null)
  assert.equal(current.unread_count, 3)
})
