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
const { FileText } = require('lucide-react')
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
