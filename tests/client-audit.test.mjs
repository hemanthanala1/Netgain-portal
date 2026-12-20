import test from 'node:test'
import assert from 'node:assert/strict'
import { clientNotificationModule } from '../lib/client-audit.ts'

test('invoice and document notifications do not appear in Support', () => {
  for (const notification of [
    { type: 'payment', title: 'Payment confirmed' },
    { type: 'document', title: 'Agreement shared' },
    { title: 'New Invoice Shared' },
    { title: 'Scope of Work Shared' },
  ]) assert.equal(clientNotificationModule(notification), 'Documents')
})

test('structured type wins over words in a support ticket title', () => {
  assert.equal(clientNotificationModule({ type: 'support', title: 'Invoice payment question' }), 'Support')
  assert.equal(clientNotificationModule({ type: 'project_update', title: 'New update' }), 'Projects')
  assert.equal(clientNotificationModule({ type: 'meeting', title: 'Invoice review' }), 'Meetings')
  assert.equal(clientNotificationModule({ title: 'Welcome to the portal' }), 'Other')
})
