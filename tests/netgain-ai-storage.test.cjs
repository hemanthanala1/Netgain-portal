const assert = require('node:assert/strict')
const fs = require('node:fs')
const { test } = require('node:test')
const ts = require('typescript')

const raw = fs.readFileSync('lib/netgain-ai/storage.ts', 'utf8')
const compiled = ts.transpileModule(raw, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const storage = {}
new Function('exports', compiled)(storage)

const actor = '4ad68f65-c735-4b5b-ab3d-27f8991696d0'
const otherActor = '4ad68f65-c735-4b5b-ab3d-27f8991696d1'
const id = 'e6a66b7b-4f8e-41fc-917a-1ab1d9cef872'
const now = '2026-12-19T00:00:00.000Z'
const conversation = { id, title: 'Example', created_at: now, updated_at: now }
const tagged = { ...conversation, owner_id: actor, archived_at: null }
const m1 = { id: id.slice(0, -1) + '1', role: 'user', content: 'First', created_at: now }
const m2 = { id: id.slice(0, -1) + '2', role: 'assistant', content: 'Second', created_at: now }

function fakeDB(results) {
  const calls = []
  const next = () => {
    assert.ok(results.length, 'Unexpected database request')
    return results.shift()
  }
  const db = {
    from(name) {
      const call = { name, query: [] }
      calls.push(call)
      const query = {
        then(resolve) { return Promise.resolve(next()).then(resolve) },
        maybeSingle() { call.query.push(['maybeSingle']); return Promise.resolve(next()) },
        single() { call.query.push(['single']); return Promise.resolve(next()) },
      }
      for (const op of ['select', 'eq', 'is', 'order', 'limit', 'insert', 'update']) {
        query[op] = (...args) => { call.query.push([op, ...args]); return query }
      }
      return query
    },
    RPC(name, args) { calls.push({ name, args }); return Promise.resolve(next()) },
  }
  db.rpc = db.RPC
  return { db, calls }
}

test('conversation list is private to actor, latest first, active, and strips metadata', async () => {
  const { db, calls } = fakeDB([{ data: [tagged] }])
  const listed = await storage.listConversations(db, actor.toUpperCase())
  assert.deepEqual(listed, [conversation])
  assert.deepEqual(calls[0].query, [
    ['select','id,title,created_at,updated_at'], ['eq','owner_id',actor], ['is','archived_at',null],
    ['order','updated_at',{ascending:false}], ['order','id',{ascending:false}], ['limit',100],
  ])
})

test('other actor receives no conversation and no message request', async () => {
  const { db, calls } = fakeDB([{ data: null }])
  assert.equal(await storage.readConversation(db, otherActor, id), null)
  assert.equal(calls.length, 1)
  assert.deepEqual(calls[0].query.slice(1,4), [['eq','owner_id',otherActor],['eq','id',id],['is','archived_at',null]])
})

test('message history is always actor scoped and returns a bounded chronological tail', async () => {
  const { db, calls } = fakeDB([{ data: tagged }, { data: [{ ...m2, owner_id: actor }, m1] }])
  assert.deepEqual(await storage.readConversation(db, actor, id), { conversation, messages: [m1,m2] })
  assert.deepEqual(calls[1].query.slice(1), [
    ['eq','owner_id',actor], ['eq','conversation_id',id], ['order','ordinal',{ascending:false}], ['limit',120],
  ])
})

test('create and archive take only validated fields on the authenticated actor', async () => {
  const { db, calls } = fakeDB([{ data: tagged }, { data: tagged }])
  assert.deepEqual(await storage.createConversation(db, actor, ' Example  '), conversation)
  assert.deepEqual(calls[0].query[0], ['insert',{ owner_id: actor, title: 'Example' }])
  assert.deepEqual(await storage.patchConversation(db, actor, id, { archive: true, owner_id: otherActor }), conversation)
  const changes = calls[1].query[0][1]
  assert.equal(changes.owner_id, undefined)
  assert.equal(changes.updated_at, changes.archived_at)
  assert.match(changes.archived_at, /^\d{4}-\d{2}-\d{2}T/)
  assert.deepEqual(calls[1].query.slice(1,4), [['eq','owner_id',actor],['eq','id',id],['is','archived_at',null]])
})

test('append relies on exactly one ownership-checking RPC, with no alternate write path', async () => {
  const { db, calls } = fakeDB([{ data: [] }, { data: [m1] }])
  assert.equal(await storage.appendMessage(db, otherActor, id, 'user', 'First'), null)
  assert.deepEqual(await storage.appendMessage(db, actor, id, 'user', 'First'), m1)
  assert.deepEqual(calls[0], {
    name: 'netgain_ai_append_message', args: {p_owner:otherActor,p_conversation:id,p_role:'user',p_content:'First'},
  })
})

test('quota is an atomic request RPC, and malformed server results fail closed', async () => {
  const { db, calls } = fakeDB([{ data: true }, { data: false }, { data: null }])
  assert.equal(await storage.reserveQuota(db, actor, 15, 100), true)
  assert.equal(await storage.reserveQuota(db, actor, 15, 100), false)
  await assert.rejects(storage.reserveQuota(db, actor, 15, 100), { code: 'unavailable' })
  assert.deepEqual(calls[0], {
    name:'netgain_ai_reserve_request', args:{ p_owner:actor,p_daily_limit:15,p_monthly_limit:100 },
  })
})

test('invalid IDs, roles, blank content and sizes do not reach database', async () => {
  const { db, calls } = fakeDB([])
  await assert.rejects(storage.listConversations(db, 'not-a-user-id'), { code: 'invalid_input' })
  await assert.rejects(storage.patchConversation(db, actor, id, { title:' ' }), { code: 'invalid_input' })
  await assert.rejects(storage.appendMessage(db, actor, id, 'system', 'hidden'), { code: 'invalid_input' })
  await assert.rejects(storage.appendMessage(db, actor, id, 'user', ' '), { code: 'invalid_input' })
  await assert.rejects(storage.appendMessage(db, actor, id, 'user', 'a'.repeat(32001)), { code: 'invalid_input' })
  await assert.rejects(storage.reserveQuota(db, actor, 0, -1), { code: 'invalid_input' })
  assert.deepEqual(calls, [])
  assert.equal(storage.conversationTitle('  Sample\n\t question '), 'Sample question')
  assert.equal(Array.from(storage.conversationTitle('🙂'.repeat(73))).length, 72)
})

test('database errors are reported generically without provider or query text', async () => {
  const { db } = fakeDB([{ error: { message: 'private query text' } }])
  await assert.rejects(storage.listConversations(db, actor), {
    name:'StorageError', message:'Conversation storage is temporarily unavailable.', code:'unavailable',
  })
})

test('migration closes public grants and uses an invoker lock for SSR-only receipt', () => {
  const sql = fs.readFileSync('supabase/netgain_ai_foundation.sql','utf8')
  for (const name of ['conversations','messages','request_quotas','execution_events']) {
    assert.match(sql, new RegExp('alter table public.netgain_ai_' + name + ' enable row level security'))
  }
  assert.match(sql, /revoke all on public\.netgain_ai_conversations, [^;]+from public, anon, authenticated, service_role/)
  assert.doesNotMatch(sql, /security definer/i)
  assert.match(sql, /foreign key \(owner_id, conversation_id\)/)
  assert.match(sql, /where owner_id = p_owner for update/)
  assert.match(sql, /at time zone 'UTC'/)
  assert.match(sql, /grant execute on function public\.netgain_ai_reserve_request\([^)]*\) to service_role/)
})

test('execution events store only reviewed, scoped metadata; unknown usage is null', async () => {
  const { db, calls } = fakeDB([{ data: null }])
  await storage.recordExecution(db, actor, {
    conversationId:id,provider:'openrouter',model:'openrouter/free',status:'succeeded',
    inputTokens:0, outputTokens:12, content:'Do not retain', secret:'Do not retain',
  })
  assert.deepEqual(calls[0], {
    name:'netgain_ai_execution_events',
    query:[['insert',{
      owner_id:actor,conversation_id:id,provider:'openrouter',model:'openrouter/free',status:'succeeded',
      input_tokens:0,output_tokens:12,total_tokens:null,
    }]],
  })
  assert.doesNotMatch(JSON.stringify(calls), /Do not retain/)
  await assert.rejects(storage.recordExecution(db, actor, {
    conversationId:id,provider:'openrouter',model:'reveal\nraw',status:'succeeded',totalTokens:-1,
  }), { code: 'invalid_input' })
  assert.equal(calls.length, 1)
})
