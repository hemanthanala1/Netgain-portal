import test from 'node:test'
import assert from 'node:assert/strict'
import { getGoogleDriveConnectionState, getGoogleDriveErrorMessage } from '../lib/google-drive-feedback.ts'

test('storage settings distinguishes missing, healthy and failed Drive links', () => {
  assert.equal(getGoogleDriveConnectionState(null), 'disconnected')
  assert.equal(getGoogleDriveConnectionState({ connected: false }), 'disconnected')
  assert.equal(getGoogleDriveConnectionState({ connected: true, status: 'connected' }), 'connected')
  assert.equal(getGoogleDriveConnectionState({ connected: true, status: 'error' }), 'reconnect')
})

test('a cancelled connection and an expired portal session get actionable messages', () => {
  assert.match(getGoogleDriveErrorMessage('access_denied'), /not granted/)
  assert.match(getGoogleDriveErrorMessage('unauthorized'), /Sign in again/)
})

test('unrecognized provider messages safely fall back to neutral feedback', () => {
  assert.match(getGoogleDriveErrorMessage('Unknown Google error'), /contact the portal administrator/)
})
