const assert = require('node:assert/strict')
const { test } = require('node:test')
const fs = require('node:fs')
const ts = require('typescript')
const React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')

const homePath = 'components/client-portal/home-section.tsx'
const pagePath = 'app/client/dashboard/page.tsx'

function render(section) {
  const code = ts.transpileModule(fs.readFileSync(homePath, 'utf8'), { compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  } }).outputText
  const exports = {}
  const containers = ['Card','CardContent','CardHeader','CardTitle','Button','Badge']
  const component = label => props => React.createElement('div', { 'data-component': label }, props.title, props.children)
  let calls = 0
  function resolve(name) {
    if (name === 'react') return { ...React, useState: value => [calls++ === 0 ? section : value, () => {}] }
    if (name === 'react/jsx-runtime') return require(name)
    if (name === '@/lib/document-status') return { clientInvoicePaymentState: () => 'unpaid', documentStatus: () => 'draft', documentStatusLabel: String }
    if (name === '@/lib/client-project-value') return { getClientProjectValueSummary: () => ({ totalValue:0, contributionByDocument:new Map(), projectNameByDocument:new Map() }) }
    if (name === '@/lib/project-execution-types') return { calculateProjectProgress: () => 0 }
    if (name === '@/lib/utils') return { cn: (...args) => args.filter(Boolean).join(' '), formatCurrency: value => '₹' + value, formatDate: String }
    if (name === '@/components/ui/reference-header') return {
      ReferencePageHeader: component('heading'), FilterRibbon: component('filter'),
      UnderlineTabs: ({tabs,activeTab}) => React.createElement('nav', {}, tabs.map(tab => React.createElement('button', { key:tab.id, 'aria-pressed':tab.id===activeTab },tab.label))),
    }
    return new Proxy({}, { get: (_, key) => containers.includes(key) ? component(key) : component(key) })
  }
  new Function('exports', 'require', code)(exports,resolve)
  return renderToStaticMarkup(React.createElement(exports.HomeSection, {
    session:null, docs:[], projects:[], hasSectionErrors:false, onRetrySections() {},
    statsSummary:{pendingQuotations:0,pendingAgreements:0,pendingSignatures:0,unpaidInvoices:0,activeProjects:0,latestNotifications:0},
    workspaceApprovals:[],workspaceRequirements:[],workspaceMilestones:[],workspaceTasks:[],workspaceReports:[],workspaceTimeline:[],
    workspaceMeetings:[],notifications:[],clientSupportTickets:[],onNavigate(){},onOpenDoc(){},onOpenAuditReports(){},
  }))
}

test('client overview renders only Summary and Updates with their existing content', () => {
  const summary = render('summary')
  const updates = render('operations')
  for (const view of [summary, updates]) {
    assert.match(view, /<nav><button aria-pressed="(?:true|false)">Summary<\/button><button aria-pressed="(?:true|false)">Updates<\/button><\/nav>/)
    assert.doesNotMatch(view, /<button[^>]*>Analytics/)
  }
  assert.match(summary, /data-component="StackedBarCard"/)
  assert.match(updates, /Audit &amp; Activity Trail/)
})

test('reports keep their dedicated viewer outside client Overview', () => {
  const page = fs.readFileSync(pagePath, 'utf8')
  assert.equal((page.match(/onViewAdsReport=\{handleViewAdsReport\}/g) || []).length, 1)
  assert.doesNotMatch(fs.readFileSync(homePath, 'utf8'), /overviewSubTab === 'analytics'/)
})
