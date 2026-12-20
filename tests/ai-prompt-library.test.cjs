const assert = require('node:assert/strict')
const fs = require('node:fs')
const { test } = require('node:test')
const ts = require('typescript')

const path = 'app/(dashboard)/ai-hub/prompts/page.tsx'
const output = ts.transpileModule(fs.readFileSync(path, 'utf8'), { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
} }).outputText

function setup() {
  const prompt = { id: 'prompt-1', title: 'Project brief', description: 'Starting template', category: 'Custom', content: 'Original prompt', tags: ['project'], status: 'active', created_at: '2026-12-19T00:00:00Z' }
  const states = [], effects = [], notices = [], writes = [], cacheWrites = []
  let cursor = 0, tree, updateResult = { data: null, error: null }, copyResult = false, settings
  settings = { id: 'settings', docs: { taxRate: 10, promptCategories: ['Custom'] }, updated_at: 'revision-one' }
  const mocks = {
    'react': {
      useState(initial) {
        const i = cursor++
        if (!(i in states)) states[i] = initial
        return [states[i], next => { states[i] = typeof next === 'function' ? next(states[i]) : next }]
      },
      useEffect(effect) { effects.push(effect) },
      useRef(value) { const i = cursor++; return states[i] ??= { current: value } },
    },
    'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }), Fragment: 'Fragment' },
    '@/lib/ai-utils': { PROMPT_CATEGORIES: ['Marketing','Custom'], downloadAsTextFile() {}, copyToClipboard: async () => copyResult },
    '@/lib/ai-prompt-scope': { AI_PROMPT_LIBRARY_STATUS: 'active' },
    '@/lib/portal-load': { withPortalLoadDeadline: read => read(new AbortController().signal) },
    '@/lib/data-cache': { setCachedData: (key,value) => cacheWrites.push({key,value}), invalidateCache() {} },
    '@/lib/utils': { formatDate: value => value },
    '@/hooks/use-toast': { useToast: () => ({ toast: value => notices.push(value) }) },
    '@/hooks/use-permissions': { usePermissions: () => ({ hasPermission: () => true }) },
    '@/components/user-provider': { useUser: () => ({ user: { name: 'Fixture manager' } }) },
    '@/lib/confirmed-write': { requireSavedRow(result) {
      if (result.error) throw new Error(result.error.message)
      if (result.data == null) throw new Error('No change was saved. Refresh and try again.')
      return result.data
    } },
    '@/lib/supabase': {
      isSupabaseConfigured: () => true,
      supabase: { from(table) {
        let operation = 'read', values, filters = []
        const result = () => {
          if (operation === 'read') return { data: table === 'ai_prompts' ? [prompt] : settings, error: null }
          writes.push({ table, operation, values, filters })
          return updateResult
        }
        return {
          select() { return this }, order() { return this }, limit() { return this }, abortSignal() { return this },
          eq(...entry) { filters.push(entry); return this }, is(...entry) { filters.push(entry); return this },
          update(value) { operation = 'update'; values = value; return this },
          insert(value) { operation = 'insert'; values = value; return this },
          then(resolve) { return Promise.resolve(result()).then(resolve) },
          maybeSingle() { return Promise.resolve(result()) },
          single() { return Promise.resolve(result()) },
        }
      } },
    },
  }
  const exports = {}
  new Function('exports', 'require', output)(exports, id => mocks[id] ?? new Proxy({}, { get: (_, key) => String(key) }))
  function render() { cursor = 0; tree = exports.default() }
  function descend(node) {
    if (Array.isArray(node)) return node.flatMap(descend)
    return node?.props ? [node, ...descend(node.props.children), ...descend(node.props.secondaryActions)] : []
  }
  const find = (type, predicate=()=>true) => descend(tree).find(node => node.type === type && predicate(node.props))
  const button = (label) => find('Button', p => p.children === label || p['aria-label'] === label)
  async function settle() { await new Promise(resolve => setImmediate(resolve)); render() }
  async function open() { render(); const initial = effects.splice(0); initial.forEach(effect => effect()); await settle() }
  async function fire(node, value) { assert.ok(node); await node.props.onClick(value); await settle() }
  return { prompt, notices, writes, cacheWrites, render, find, button, open, settle, fire,
    response: value => { updateResult = value }, settings: value => { settings = value },
  }
}
test('prompt edit and archive require a confirmed database row and preserve the dialog after failure', async () => {
  const h = setup()
  await h.open()
  await h.fire(h.button('Edit'))
  assert.ok(h.button('Save Changes'))
  await h.fire(h.button('Save Changes'))
  assert.equal(h.notices.at(-1).title, 'Could not update prompt')
  assert.ok(h.button('Save Changes'))
  assert.equal(h.cacheWrites.length, 1)
  h.response({ data: { ...h.prompt, title: 'Canonical row' }, error: null })
  await h.fire(h.button('Save Changes'))
  assert.equal(h.notices.at(-1).title, 'Prompt Updated')
  assert.equal(h.cacheWrites.at(-1).value[0].title, 'Canonical row')

  await h.fire(h.button('Archive'))
  h.response({ data:null, error:{message:'RLS denied'} })
  await h.fire(h.find('Button', p=>p.children === 'Archive'))
  assert.equal(h.notices.at(-1).title,'Could not archive prompt')
  assert.equal(h.find('AlertDialog', p=>p.open)?.props.open,true)
  assert.equal(h.cacheWrites.at(-1).value.length,1)
  h.response({ data:{id:h.prompt.id}, error:null })
  await h.fire(h.find('Button', p=>p.children === 'Archive'))
  assert.equal(h.notices.at(-1).title,'Prompt Archived')
  assert.equal(h.cacheWrites.at(-1).value.length,0)
})

test('clipboard denial never reports success', async () => {
  const h = setup()
  await h.open()
  await h.fire(h.find('Button', p => Array.isArray(p.children) && p.children.includes('Copy')))
  assert.equal(h.notices.at(-1).title, 'Could not copy')
  assert.equal(h.notices.at(-1).variant, 'destructive')
})

test('saving a category merges latest workspace docs and compares its revision', async () => {
  const h = setup()
  await h.open()
  await h.fire(h.button('Manage Categories'))
  h.settings({ id:'settings', docs:{ taxRate:42, promptCategories:['Custom','Support'] }, updated_at:'revision-two' })
  h.find('Input', p=>p.placeholder === 'New Category Name').props.onChange({target:{value:'Internal'}})
  h.render()
  h.response({ data:{id:'settings'}, error:null })
  await h.fire(h.button('Add'))
  assert.deepEqual(h.writes.at(-1).values.docs, {taxRate:42,promptCategories:['Custom','Support','Internal']})
  assert.deepEqual(h.writes.at(-1).filters, [['id','settings'],['updated_at','revision-two']])
  assert.equal(h.notices.at(-1).title,'Category Added')
})
