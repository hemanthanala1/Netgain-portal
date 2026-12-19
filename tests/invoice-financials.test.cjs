const assert = require('node:assert/strict')
const { test } = require('node:test')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')
function load(path) {
  const exports = {}
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, { exports, require: key => load('lib/' + key.slice(2) + '.ts') })
  return exports
}
const { invoiceFinancialTotals, invoiceFinancialState } = load('lib/invoice-financials.ts')
const { documentStatus } = load('lib/document-status.ts')
const day = '2026-12-19'
test('invoice balances/count match the overdue list and preserve the due day', () => {
  const rows = [
    { id: 'past-due', status: 'draft', published: true, due: '2026-12-18', amount: '23000' },
    { id: 'paid-1', status: 'paid', due: '2026-12-18', amount: 10000 },
    { id: 'paid-2', status: 'published', payment_date: day, published: true, amount: 5200 },
    { id: 'future-draft', status: 'draft', due: '2026-12-17', amount: 10 },
    { id: 'void', status: 'void', paid_at: day, published: true, due: '2026-12-17', amount: 99 },
    { id: 'cancelled', status: 'cancelled', published: true, due: '2026-12-17', amount: 10 },
    { id: 'refunded', status: 'refunded', published: true, due: '2026-12-17', amount: 5 },
  ]
  assert.deepEqual({ ...invoiceFinancialTotals([...rows, rows[0]], day) }, {
    total: 38200, paid: 15200, pending: 23000, overdue: 23000, overdueCount: 1,
  })
  assert.deepEqual(rows.filter(row => documentStatus('Invoice', row, false, day) === 'overdue').map(row => row.id), ['past-due'])
  assert.equal(invoiceFinancialState({ status: 'sent', published: true, due: day }, day), 'pending')
})
test('service averages are independent of payment period and actual price availability', () => {
  const { servicePriceAverage } = load('lib/service-report-pricing.ts')
  const rows = [
    { pricing: 'fixed', base_price: '50' }, { pricing: 'fixed', base_price: 100 },
    { pricing: 'monthly', base_price: 500 }, { pricing: 'monthly', base_price: null },
    { pricing: 'fixed', base_price: '' }, { pricing: 'custom', base_price: 60 },
  ]
  assert.equal(servicePriceAverage(rows, 'fixed'), 75)
  assert.equal(servicePriceAverage(rows, 'monthly'), 500)
  assert.equal(servicePriceAverage(rows.slice(0, 2), 'monthly'), null)
})
