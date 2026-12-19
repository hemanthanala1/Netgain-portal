const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require('typescript')
const { test } = require('node:test')

function load(path, importer = require) {
  const text = fs.readFileSync(path, 'utf8')
  const result = ts.transpileModule(text, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const exports = {}
  new Function('exports', 'require', result)(exports, importer)
  return exports
}
const storage = load('lib/netgain-ai/storage.ts')
const p = load('lib/netgain-ai/proposals.ts', name => name === './storage' ? storage : require(name))
const actor = '4ad68f65-c735-4b5b-ab3d-27f8991696d0'
const request = 'ca61fdd0-b82b-486e-a85a-9bb3c12d8e48'
const id = '02362186-8e3c-4d1e-bcf3-30552379c63d'
const revision = '406aab26-b932-49d0-b788-906d4a9967f8'
const payload = { name: 'Controlled fixture', email: 'fixture@example.test', note: 'one\ntwo' }
const pending = {
  id, revision, payload, status: 'pending', created_at:'2026-12-19T00:00:00Z',
  expires_at:'2026-12-19T00:30:00Z', resolved_at:null,
}
function setup(results) {
  const calls = []
  const db = { rpc(name, input) {
    calls.push([name, input])
    assert.ok(results.length, 'Unexpected database request')
    return Promise.resolve(results.shift())
  } }
  return { db, calls }
}

test('proposal inputs are normalized and limited to the allowed prospect fields', () => {
  assert.deepEqual(p.normalizeProspectPayload({
    name:'  Controlled fixture ',email:' FIXTURE@Example.TEST ',business:' ',note:'one\r\ntwo',
  }), payload)
  assert.equal(p.normalizeProspectPayload({ ...payload, password:'not allowed' }), null)
  assert.equal(p.normalizeProspectPayload({ ...payload, status:'approved' }), null)
  assert.equal(p.normalizeProspectPayload({ ...payload, business:'x'.repeat(161) }), null)
  assert.equal(p.normalizeProspectPayload({ ...payload, name:'bad\nname' }), null)
  assert.equal(p.normalizeProspectPayload({ ...payload, email:'missing_domain' }), null)
  assert.equal(p.normalizeProspectPayload({ ...payload, note:'bad\x00note' }), null)
})

test('create scopes the idempotency ID to the verified owner and exposes no extra columns', async () => {
  const { db, calls } = setup([
    { data: { proposal: { ...pending, owner_id: actor, request_id: request }, replayed: false } },
    { data: { proposal: pending, replayed: true } },
    { data: null },
  ])
  assert.deepEqual(await p.createProspectProposal(db, actor.toUpperCase(), request, payload), { proposal: pending, replayed:false })
  assert.deepEqual(await p.createProspectProposal(db, actor, request, payload), { proposal: pending, replayed:true })
  assert.equal(await p.createProspectProposal(db, actor, request, {...payload,name:'Changed'}), null)
  assert.deepEqual(calls[0], ['netgain_ai_create_prospect_proposal', { p_owner:actor,p_request:request,p_payload:payload }])
})

test('read and list scope owner and project exact proposal fields', async () => {
  const { db, calls } = setup([{ data:null }, { data: { ...pending, private:'hide me' } }, { data:[pending] }])
  assert.equal(await p.readProspectProposal(db, actor, id), null)
  assert.deepEqual(await p.readProspectProposal(db, actor, id), pending)
  assert.deepEqual(await p.listProspectProposals(db, actor), [pending])
  assert.deepEqual(calls.at(-1), ['netgain_ai_list_prospect_proposals',{ p_owner:actor }])
})

test('only owner, proposal, revision and decision reach the atomic resolve RPC', async () => {
  const approved = { ...pending, status:'approved', resolved_at:'2026-12-19T00:01:00Z' }
  const expired = { ...pending, status:'expired', resolved_at:pending.expires_at }
  const { db, calls } = setup([{ data:null }, { data:{proposal:approved,replayed:false} }, { data:{proposal:expired,replayed:true} }])
  assert.equal(await p.resolveProspectProposal(db, actor, id, request, 'approve'), null)
  assert.deepEqual(await p.resolveProspectProposal(db, actor, id, revision, 'approve', {...payload,name:'Tampered'}), {proposal:approved,replayed:false})
  assert.deepEqual(await p.resolveProspectProposal(db, actor, id, revision, 'approve'), {proposal:expired,replayed:true})
  assert.deepEqual(calls[1], ['netgain_ai_resolve_prospect_proposal', {
    p_owner:actor,p_id:id,p_revision:revision,p_decision:'approve',
  }])
})

test('invalid input and malformed DB records fail before data reaches caller', async () => {
  const { db, calls } = setup([{ data:{ ...pending, expires_at:'bad' } }, { error:{message:'do not reveal'} }])
  await assert.rejects(p.resolveProspectProposal(db, actor, id, revision, 'remember'), {code:'invalid_input'})
  await assert.rejects(p.readProspectProposal(db, actor, 'malformed'), {code:'invalid_input'})
  assert.equal(calls.length, 0)
  await assert.rejects(p.readProspectProposal(db, actor, id), {code:'unavailable'})
  await assert.rejects(p.listProspectProposals(db, actor), {code:'unavailable',message:'Conversation storage is temporarily unavailable.'})
})

test('migration restricts browser access, keeps payload immutable and checks expiry after the row lock', () => {
  const s = fs.readFileSync('supabase/netgain_ai_prospect_proposals.sql','utf8')
  assert.match(s, /enable row level security/)
  assert.match(s, /revoke all on public\.netgain_ai_prospect_proposals from public, anon, authenticated, service_role/)
  assert.match(s, /grant update \(status, resolved_at\)/)
  assert.match(s, /unique \(owner_id, request_id\)/)
  assert.match(s, /revision = p_revision for update;[\s\S]*v_at := clock_timestamp\(\);[\s\S]*expires_at <= v_at/)
  assert.doesNotMatch(s, /\b(?:crm_clients|client_accounts|security definer)\b/i)
})
