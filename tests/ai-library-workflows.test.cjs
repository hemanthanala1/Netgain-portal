const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')

const date = '2026-12-20T10:00:00Z'
const skills = [{ id: 'skill-1', name: 'Example skill', category: 'Custom', compatible_ai: 'Claude', current_version: '1.0.0', created_at: date, downloads: 0 }]
const documents = [{ id: 'kb-1', title: 'Example document', folder: 'General', created_at: date }]

function fixture(page) {
  const skillPage = page === 'skills'
  const table = skillPage ? 'ai_skills' : 'ai_knowledge_base'
  const source = fs.readFileSync(`app/(dashboard)/ai-hub/${page}/page.tsx`, 'utf8')
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const slots = []
  const effects = []
  const toasts = []
  const requests = []
  let at = 0
  const state = { configured: true, listError: false, versionError: false, failedDelete: false, failedWrite: false }
  const db = {
    from(tableName) {
      let method = 'read'
      let payload
      const control = {
        select() { return this }, eq() { return this }, order() { return this }, limit() { return this }, abortSignal() { return this },
        maybeSingle() { return this },
        delete() { method = 'delete'; return this }, update(value) { method = 'update'; payload = value; return this },
        insert(value) { method = 'insert'; payload = value; return this },
        then(resolve, reject) {
          requests.push({ table: tableName, method, payload })
          let result = { data: [], error: null }
          if (method === 'read' && tableName === table) result = state.listError ? { data: null, error: {} } : { data: skillPage ? skills : documents, error: null }
          if (method === 'read' && tableName === 'company_settings') result = { data: { id: 'company', docs: {} }, error: null }
          if (method === 'read' && tableName === 'ai_skill_versions') result = state.versionError ? { data: null, error: {} } : { data: [{ id: 'version-1', version: '1.0.0', created_at: date, file_url: '' }], error: null }
          if (method === 'delete') result = state.failedDelete ? { data: null, error: {} } : { data: { id: 'deleted' }, error: null }
          if (method === 'insert' || method === 'update') result = state.failedWrite ? { data: null, error: {} } : { data: { id: 'saved' }, error: null }
          return Promise.resolve(result).then(resolve, reject)
        },
      }
      return control
    },
  }
  const React = {
    useState(initial) {
      const index = at++
      if (!slots[index]) slots[index] = { value: initial }
      return [slots[index].value, value => { slots[index].value = typeof value === 'function' ? value(slots[index].value) : value }]
    },
    useRef(initial) {
      const index = at++
      return slots[index] ??= { current: initial }
    },
    useEffect(effect, deps) {
      const index = at++
      const prior = slots[index]
      if (!prior || deps.some((dep, i) => dep !== prior.deps[i])) {
        prior?.cleanup?.()
        const slot = slots[index] = { deps }
        effects.push(() => { slot.cleanup = effect() })
      }
    },
  }
  const mocked = new Map(Object.entries({
    react: React,
    'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
    '@/lib/supabase': { supabase: db, isSupabaseConfigured: () => state.configured },
    '@/hooks/use-permissions': { usePermissions: () => ({ hasPermission: () => true }) },
    '@/components/user-provider': { useUser: () => ({ user: { name: 'Fixture user' } }) },
    '@/hooks/use-toast': { useToast: () => ({ toast: toast => toasts.push(toast) }) },
    '@/lib/data-cache': { setCachedData() {}, invalidateCache() {} },
    '@/lib/portal-load': { withPortalLoadDeadline: read => read(new AbortController().signal) },
    '@/lib/utils': { formatDate: value => value },
    '@/lib/ai-utils': { formatFileSize: () => '1 byte' },
  }))
  const exports = {}
  vm.runInNewContext(code, {
    exports, queueMicrotask, console,
    require: id => mocked.get(id) ?? new Proxy({}, { get: (_, key) => key }),
    FileReader: class { readAsDataURL() { this.onerror() } },
  })
  function render() {
    at = 0
    const result = exports.default()
    for (const run of effects.splice(0)) run()
    return result
  }
  return { render, requests, state, toasts }
}

function nodes(node) {
  if (Array.isArray(node)) return node.flatMap(nodes)
  if (!node || !node.props) return []
  return [node, ...nodes(node.props.children), ...nodes(node.props.secondaryActions)]
}
function textOf(node) {
  if (Array.isArray(node)) return node.map(textOf).join('')
  return node?.props ? textOf(node.props.children) : typeof node === 'string' ? node : ''
}
const settle = () => new Promise(resolve => setImmediate(resolve))

for (const page of ['skills', 'knowledge']) {
  test(`${page} library only changes after confirmed writes and distinguishes failed loading`, async () => {
    const f = fixture(page)
    f.state.listError = true
    f.render(); await settle()
    const loadError = nodes(f.render()).find(node => node.type === 'PageLoadState')
    assert.equal(loadError.props.failed, true)
    f.state.listError = false
    loadError.props.onRetry(); f.render(); await settle()
    const tree = f.render()
    const deleteButton = nodes(tree).find(node => node.type === 'Button' && node.props['aria-label'] === 'Delete')
    deleteButton.props.onClick()
    const dialog = nodes(f.render()).find(node => node.type === 'AlertDialogAction')
    f.state.failedDelete = true
    dialog.props.onClick({ preventDefault() {} }); await settle()
    assert.match(textOf(f.render()), /Example (skill|document)/)
    assert.match(f.toasts.at(-1).title, /Could not remove/)
    f.state.failedDelete = false
    nodes(f.render()).find(node => node.type === 'AlertDialogAction').props.onClick({ preventDefault() {} }); await settle()
    assert.doesNotMatch(textOf(f.render()), /Example (skill|document)/)
    assert.match(f.toasts.at(-1).title, /removed/)
  })

  test(`${page} read failures do not save an empty selected file`, async () => {
    const f = fixture(page)
    f.render(); await settle()
    const header = nodes(f.render()).find(node => node.type === 'PageHeader')
    header.props.primaryAction.onClick()
    nodes(f.render()).find(node => node.type === 'FileUpload').props.onFilesSelected([{ name: 'broken.test', size: 40, type: 'application/octet-stream' }])
    const publish = nodes(f.render()).find(node => node.type === 'Button' && ['Publish Skill', 'Add Document'].includes(textOf(node)))
    await publish.props.onClick()
    assert.match(f.toasts.at(-1).description, /Could not read the selected file/)
    assert.equal(f.requests.filter(request => request.method === 'insert').length, 0)
  })
}

test('skill version history clears prior items and surfaces reads that fail', async () => {
  const f = fixture('skills')
  f.render(); await settle()
  const openHistory = nodes(f.render()).find(node => node.type === 'Button' && node.props['aria-label'] === 'Version History')
  await openHistory.props.onClick()
  const timeline = nodes(f.render()).find(node => node.type === 'VersionTimeline')
  assert.equal(timeline.props.versions[0].canDownload, false)
  f.state.versionError = true
  await openHistory.props.onClick()
  const view = nodes(f.render())
  assert.equal(view.find(node => node.type === 'PageLoadState').props.failed, true)
  assert.ok(!view.some(node => node.type === 'VersionTimeline'))
})
