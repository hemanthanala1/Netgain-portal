import assert from 'node:assert/strict'
import test from 'node:test'
import { requestProjectFiles } from '../lib/project-file-request.ts'

test('portal files finish even while a Drive status request hangs', async () => {
  let driveSignal
  const drive = requestProjectFiles(signal => {
    driveSignal = signal
    return new Promise(() => {})
  }, 12)
  const rejected = assert.rejects(drive, /timed out/)
  const portal = await requestProjectFiles(async () => [{ id: 'synthetic-file' }])
  assert.deepEqual(portal, [{ id: 'synthetic-file' }])
  assert.equal(driveSignal.aborted, false)
  await rejected
  assert.equal(driveSignal.aborted, true)
})

test('a failed portal query rejects instead of converting failure to an empty result', async () => {
  await assert.rejects(requestProjectFiles(async () => { throw new Error('Database unavailable') }), /Database unavailable/)
})

test('a new request after timeout can succeed and the old request remains expired', async () => {
  let finishOld
  const old = requestProjectFiles(() => new Promise(resolve => { finishOld = resolve }), 8)
  await assert.rejects(old, /timed out/)
  assert.deepEqual(await requestProjectFiles(async () => ['new-folder-file']), ['new-folder-file'])
  finishOld(['old-folder-file'])
  await assert.rejects(old, /timed out/)
})
