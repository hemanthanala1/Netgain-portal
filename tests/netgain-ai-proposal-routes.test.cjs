const { test } = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')

function load(path, mocks, env = {}) {
  const js = ts.transpileModule(fs.readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const exports = {}
  vm.runInNewContext(js, { exports, require: name => {
    if (!(name in mocks)) throw new Error(name)
    return mocks[name]
  }, Response, Date, Boolean, process: { env } })
  return exports
}
const aiError = (error, status) => Response.json({ error }, { status })
const base = {
  'next/server': { NextResponse: Response },
  '@/lib/netgain-ai/server': { aiError, privateHeaders: {}, smallJson: request => request.json() },
}
const owner = 'owner', id = 'valid-id', revision = 'valid-revision'
const validId = value => value === id || value === revision
const request = data => ({ json: async () => data })
const context = { params: Promise.resolve({ id }) }
const pending = { status: 'pending', revision, expires_at: new Date(Date.now() + 180000).toISOString(), payload: { name: 'Sample', email: 'fixture@example.test' } }

test('preview requires staging identity, opt-in and CRM read/create, never production', async () => {
  let permissions = ['crm:read', 'crm:create']
  const mocks = {
    '@/lib/ads/server-guard': { supabaseEndpoint: 'https://staging.example.test' },
    '@/lib/server-permissions': { serverHasPermission: (p,m,o) => p.includes(m + ':' + o) },
    './server': { aiEnabled: () => true, aiError, requireAiStaff: async () => ({ actor: { permissions } }) },
  }
  const env = { NETGAIN_AI_PROSPECT_PREVIEW: 'true', NETGAIN_AI_PROSPECT_STAGING_URL: 'https://staging.example.test' }
  const file = 'lib/netgain-ai/prospect-access.ts'
  assert.equal(load(file,mocks,{...env,VERCEL_ENV:'production'}).prospectPreviewEnabled(),false)
  assert.equal(load(file,mocks,{...env,NETGAIN_AI_PROSPECT_STAGING_URL:'https://wrong.example.test'}).prospectPreviewEnabled(),false)
  assert.equal(load(file,mocks,{...env,NETGAIN_AI_PROSPECT_PREVIEW:'false'}).prospectPreviewEnabled(),false)
  const a = load(file,mocks,{...env,VERCEL_ENV:'preview'})
  assert.equal(a.prospectPreviewEnabled(),true)
  assert.ok((await a.requireProspectStaff({})).actor)
  permissions = ['crm:read']
  assert.equal((await a.requireProspectStaff({})).error.status,403)
})

test('proposal approval verifies owner and revision, rechecks canonical email, and cannot rewrite payload', async () => {
  let proposal = pending, exists = false, allows = true, duplicateChecks = 0, resolutions = 0
  const { PATCH } = load('app/api/netgain-ai/proposals/[id]/route.ts', {
    ...base,
    '@/lib/netgain-ai/prospect-access': {
      requireProspectStaff: async () => allows ? {actor:{id:owner},db:{},accessToken:'actor-session'} : {error:aiError('Denied',403)},
      prospectEmailExists: async (token,email) => { duplicateChecks++; assert.equal(token,'actor-session'); assert.equal(email,pending.payload.email); return exists },
    },
    '@/lib/netgain-ai/proposals': {
      isProposalId: validId,
      readProspectProposal: async (_db,actor,target) => { assert.equal(actor,owner); assert.equal(target,id); return proposal },
      resolveProspectProposal: async (_db,actor,target,version,decision) => {
        resolutions++
        assert.deepEqual([actor,target,version,decision],[owner,id,revision,'approve'])
        return { proposal: { ...proposal, status: 'approved' }, replayed: false }
      },
    },
  })
  const proper = request({ revision, decision:'approve' })
  allows = false
  assert.equal((await PATCH(proper,context)).status,403)
  allows = true
  proposal = null
  assert.equal((await PATCH(proper,context)).status,404)
  proposal = { ...pending, revision: id }
  assert.equal((await PATCH(proper,context)).status,409)
  proposal = pending
  assert.equal((await PATCH(request({revision,decision:'approve',payload:{name:'Unreviewed'}}),context)).status,400)
  assert.equal(duplicateChecks,0)
  exists = true
  assert.equal((await PATCH(proper,context)).status,409)
  assert.equal(resolutions,0)
  exists = false
  const result = await PATCH(proper,context)
  assert.equal(result.status,200)
  assert.equal((await result.json()).proposal.status,'approved')
  assert.equal(resolutions,1)
  assert.equal(duplicateChecks,2)
})

test('create path binds request key to the private payload and refuses changed reuse', async () => {
  let saves = 0, prior = null
  const { POST } = load('app/api/netgain-ai/proposals/route.ts', {
    ...base,
    '@/lib/netgain-ai/prospect-access': { requireProspectStaff:async()=>({actor:{id:owner},db:{}}) },
    '@/lib/netgain-ai/registry': {obviousSecret: value=> value==='obvious-secret'},
    '@/lib/netgain-ai/proposals': {
      isProposalId: validId, normalizeProspectPayload: x=>x,
      createProspectProposal: async (_db,actor,key,payload) => {
        assert.equal(actor,owner); assert.equal(key,id); saves++
        if (prior && prior.name !== payload.name) return null
        const replayed=Boolean(prior); prior=payload; return { proposal:pending,replayed }
      },
    },
  })
  assert.equal((await POST(request({requestId:id,payload:pending.payload}))).status,201)
  assert.equal((await POST(request({requestId:id,payload:pending.payload}))).status,200)
  assert.equal((await POST(request({requestId:id,payload:{...pending.payload,name:'Changed'}}))).status,409)
  assert.equal((await POST(request({requestId:id,payload:{...pending.payload,note:'obvious-secret'}}))).status,400)
  assert.equal(saves,3)
})
