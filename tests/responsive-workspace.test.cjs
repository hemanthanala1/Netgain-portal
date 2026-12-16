const assert = require('node:assert/strict')
const { test } = require('node:test')
const React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')
const ts = require('typescript')
const fs = require('node:fs')
const path = require('node:path')

// Load the portal's TSX directly for server-rendering tests without a Next server.
const cache = new Map()
function load(file, base = process.cwd()) {
  if (!file.startsWith('.') && !file.startsWith('@/')) return require(file)
  const name = file.startsWith('@/') ? path.resolve(file.slice(2)) : path.resolve(base, file)
  if (cache.has(name)) return cache.get(name)
  const source = fs.readFileSync(name + (fs.existsSync(name + '.tsx') ? '.tsx' : '.ts'), 'utf8')
  const code = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true,
  }}).outputText
  const exports = {}
  cache.set(name, exports)
  new Function('exports', 'require', code)(exports, dep => load(dep, path.dirname(name)))
  return exports
}

const { DataTable } = load('@/components/ui/data-table')
const { WorkspaceNav } = load('@/components/layout/workspace-nav')
const { FileText } = load('@/components/ui/icons')
const rows = Array.from({ length: 15 }, (_, i) => ({
  id: i + 1, title: 'Campaign #' + (i + 1), status: i % 2 ? 'Draft' : 'Published', platform: 'Meta',
}))
const props = {
  data: rows,
  columns: ['title', 'platform', 'status'].map(key => ({ header: key, accessor: key, sortable: true })),
  searchKeys: ['title'],
  compact: row => ({ title: row.title, status: row.status, subtitle: row.platform }),
  tabletColumns: ['title', 'status'],
  filterDefs: [{ key: 'status', label: 'Status', options: ['Draft', 'Published'].map(value => ({ value, label: value })) }],
  enableBulkSelect: true,
}

test('list, tablet details and desktop table share the same first page', () => {
  const html = renderToStaticMarkup(React.createElement(DataTable, props))
  assert.equal(html.match(/aria-label="Row details"/g).length, 12)
  assert.equal(html.match(/aria-label="Select Campaign/g).length, 12)
  assert.match(html, /1–12 of 15/)
  assert.doesNotMatch(html, /Campaign #13/)
  assert.match(html, /aria-label="Next page"/)
})

test('status and search apply to compact and full rows together', () => {
  const html = renderToStaticMarkup(React.createElement(DataTable, {
    ...props, filters: { status: 'Draft' }, initialSearch: '#1',
  }))
  assert.match(html, /3 of 15 records/)
  assert.match(html, /Select Campaign #12/)
  assert.doesNotMatch(html, /Campaign #11/)
  assert.match(html, /Remove filter: Status: Draft/)
})

test('empty results retain the controls to clear filters', () => {
  const html = renderToStaticMarkup(React.createElement(DataTable, { ...props, initialSearch: 'unmatched' }))
  assert.match(html, /No results found/)
  assert.match(html, /Clear all/)
  assert.doesNotMatch(html, /aria-label="Next page"/)
})

test('the current route is exposed in both navigation layouts', () => {
  const items = [{ label: 'Documents', icon: FileText, active: true, href: '/documents' }]
  const html = renderToStaticMarkup(React.createElement(WorkspaceNav, {
    groups: [{ label: 'Workspace', items }], shortcuts: items, open: false, name: 'Netgain Studio',
    logo: '/logo.png', storageKey: 'qa', subtitle: 'Workspace', onOpenChange() {},
  }))
  assert.equal(html.match(/aria-current="page"/g).length, 2)
  assert.equal(html.match(/href="\/documents"/g).length, 2)
  assert.match(html, /More/)
  assert.match(html, /aria-label="Collapse sidebar"[^>]*aria-expanded="true"/)
  assert.match(html, /aria-label="Expand navigation"/)
  assert.match(html, /aria-controls="qa-panel-0"/)
  assert.match(html, /id="qa-panel-0"/)
})

test('document line items retain mobile labels in both editor variants', () => {
  const { LineItemsTable } = load('@/components/ui/line-items-table')
  for (const variant of ['simple', 'full']) {
    const html = renderToStaticMarkup(React.createElement(LineItemsTable, {
      variant, onChange() {},
      items: [{ service_name: 'Site review', quantity: 1, unit_price: 5000, tax: 0, discount: 0, total: 5000 }],
    }))
    for (const field of ['Service', 'Unit price', 'Discount', 'Total', 'Actions']) {
      assert.ok(html.includes('data-field="' + field + '"'))
    }
    assert.equal(html.includes('data-field="Quantity"'), variant === 'full')
    assert.match(html, /aria-label="Delete line item"/)
  }
})

test('both sign-in forms start masked and the visibility button cannot submit', () => {
  const { LoginForm } = load('@/components/layout/login-form')
  for (const client of [true, false]) {
    const html = renderToStaticMarkup(React.createElement(LoginForm, {
      client, email: '', password: '', loading: false, onSubmit() {}, setEmail() {}, setPassword() {},
    }))
    assert.match(html, client ? /Client sign in/ : /Team sign in/)
    assert.match(html, /type="password"/)
    assert.match(html, /<button[^>]*type="button"[^>]*aria-label="Show password"[^>]*aria-controls="password"/)
    assert.doesNotMatch(html, /forgot password/i)
  }
})

test('empty periods show an explanation and no invented amounts', () => {
  const { StackedBarCard } = load('@/components/ui/reference-charts')
  const html = renderToStaticMarkup(React.createElement(StackedBarCard, {
    title: 'Invoices', data: [{ label: 'May', primary: 0, secondary: 0 }],
  }))
  assert.match(html, /No amounts to show/)
  assert.doesNotMatch(html, /hatched-bar-track/)
})

test('the distribution ring only draws positive values and lists the full breakdown', () => {
  const { DonutDistributionCard } = load('@/components/ui/reference-charts')
  const html = renderToStaticMarkup(React.createElement(DonutDistributionCard, {
    title: 'Revenue', centerValue: '100',
    slices: [0, 25, 0, 0, 75].map((value, i) => ({ name: 'Client ' + i, value })),
  }))
  assert.equal(html.match(/stroke-dasharray=/g).length, 2)
  assert.match(html, /Client 4/)
  assert.match(html, /75.0%/)
})

test('portal icons inherit their control color and allow an explicit accessible name', () => {
  const icons = load('@/components/ui/icons')
  for (const [name, Icon] of Object.entries(icons)) {
    const html = renderToStaticMarkup(React.createElement(Icon, { size: 16, className: 'test' }))
    assert.match(html, /<svg[^>]*width="16" height="16"/, name)
    assert.match(html, /stroke="currentColor"/, name)
    assert.match(html, /aria-hidden="true"/, name)
    assert.match(html, /<path d="M/, name)
  }
  const labeled = renderToStaticMarkup(React.createElement(icons.Bell, { 'aria-label': 'Notifications' }))
  assert.doesNotMatch(labeled, /aria-hidden/)
})

test('repeated destinations have independent gradients in sidebar and mobile shortcuts', () => {
  const items = [{ label: 'Support', icon: 'support', active: true, href: '/support' }]
  const html = renderToStaticMarkup(React.createElement(WorkspaceNav, {
    groups: [{ label: 'Workspace', items }], shortcuts: items, open: false, name: 'Netgain Studio',
    logo: '/logo.png', storageKey: 'qa', subtitle: 'Workspace', onOpenChange() {},
  }))
  const ids = [...html.matchAll(/<linearGradient id="([^"]+)"/g)].map(match => match[1])
  assert.equal(ids.length, 3)
  assert.equal(new Set(ids).size, ids.length)
  for (const id of ids) assert.ok(html.includes('url(#' + id + ')'))
  assert.equal(html.match(/aria-label="Support"/g).length, 2)
})

test('client support makes completed requests easy to find when none are active', () => {
  const { SupportInbox } = load('@/components/support/inbox')
  const inbox = tickets => renderToStaticMarkup(React.createElement(SupportInbox, {
    projects: [], tickets, onOpen() {},
  }))
  const completed = inbox([{ id: 'closed', title: 'Finished', status: 'closed' }])
  assert.match(completed, /No active requests/)
  assert.match(completed, /View completed requests/)
  assert.doesNotMatch(inbox([]), /View completed requests/)
  assert.doesNotMatch(inbox([{ id: 'open', title: 'Active', status: 'open' }]), /View completed requests/)
})

test('project progress exposes zero and partial values to screen readers', () => {
  const { Progress } = load('@/components/ui/progress')
  for (const value of [0, 45, 100]) {
    const html = renderToStaticMarkup(React.createElement(Progress, { value, 'aria-label': 'Overall progress' }))
    assert.ok(html.includes('aria-valuenow="' + value + '"'))
  }
})
