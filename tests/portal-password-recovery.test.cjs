const assert = require('node:assert/strict')
const fs = require('node:fs')
const test = require('node:test')
const ts = require('typescript')

function load(enabled) {
  const code = ts.transpileModule(fs.readFileSync('lib/portal-recovery.ts','utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const exports = {}
  new Function('exports', 'require', 'process', code)(exports, require, {
    env: { NEXT_PUBLIC_ENABLE_PASSWORD_RECOVERY: String(enabled), NEXT_PUBLIC_PASSWORD_RECOVERY_ORIGIN: 'https://erp.example.test/' },
  })
  return exports
}

test('recovery callbacks are fixed for each portal and off without rollout opt-in', () => {
  const mod = load(true)
  assert.equal(mod.makeRecoveryRedirect('staff', 'https://erp.example.test'), 'https://erp.example.test/login/reset-password')
  assert.equal(mod.makeRecoveryRedirect('client', 'https://erp.example.test'), 'https://erp.example.test/client/login/reset-password')
  assert.equal(mod.makeRecoveryRedirect('staff', 'https://preview.example.test'), null)
  assert.equal(load(false).makeRecoveryRedirect('staff', 'https://erp.example.test'), null)
})

test('only the role-specific verifier may persist across recovery tabs', () => {
  const { createRecoveryStorage } = load(true)
  const keys = new Map([['regular-session', 'existing']])
  const persistent = { getItem: k=>keys.get(k)??null, setItem: (k,v)=>keys.set(k,v), removeItem:k=>keys.delete(k) }
  const staff = createRecoveryStorage('staff-recovery', persistent)
  const client = createRecoveryStorage('client-recovery', persistent)
  staff.setItem('staff-recovery', 'in-memory-session')
  staff.setItem('staff-recovery-code-verifier', 'disposable-verifier')
  assert.equal(staff.getItem('staff-recovery'), 'in-memory-session')
  assert.equal(staff.getItem('regular-session'), null)
  assert.equal(client.getItem('staff-recovery-code-verifier'), null)
  assert.equal(createRecoveryStorage('staff-recovery', persistent).getItem('staff-recovery'), null)
  assert.equal(keys.get('staff-recovery-code-verifier'), 'disposable-verifier')
  staff.removeItem('staff-recovery-code-verifier')
  assert.deepEqual([...keys.entries()], [['regular-session', 'existing']])
})

test('password update requires the expected recovery exchange and a strong matching password', async () => {
  const { exchangeRecoveryCode, recoveryPasswordError } = load(true)
  const auth = (redirectType, session, error) => ({ auth: { exchangeCodeForSession: async () => ({ data: { redirectType, session }, error }) } })
  assert.equal(await exchangeRecoveryCode(auth('recovery', {}, null), 'fixture'), true)
  assert.equal(await exchangeRecoveryCode(auth(null, {}, null), 'fixture'), false)
  assert.equal(await exchangeRecoveryCode(auth('recovery', null, null), 'fixture'), false)
  assert.equal(await exchangeRecoveryCode(auth('recovery', {}, new Error('expired')), 'fixture'), false)
  assert.equal(recoveryPasswordError('SamplePass12!', 'SamplePass12!'), '')
  assert.match(recoveryPasswordError('SamplePass12!', 'OtherSample12!'), /match/)
  assert.match(recoveryPasswordError('alllowercase12', 'alllowercase12'), /uppercase/)
})
