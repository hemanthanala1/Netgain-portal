const test = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { transpileModule, ModuleKind, ScriptTarget } = require('typescript')
const xlsx = require('xlsx')
const load = (name, context = require) => {
  const source = readFileSync(new URL('../lib/' + name + '.ts', 'file://' + __filename), 'utf8')
  const { outputText } = transpileModule(source, {compilerOptions:{module:ModuleKind.CommonJS,target:ScriptTarget.ES2022}})
  const exports = {}
  new Function('exports', 'require', outputText)(exports, context)
  return exports
}
const parser = load('service-sheet-import')
const { parseServiceCsv, parseServiceSheet, resolveServiceImportRange, serviceImportKey } = parser
const { readServiceWorkbook } = load('read-service-workbook', path => path === './service-sheet-import' ? parser : require(path))
const categories = [{id:'1', name:'Web Development'}, {id:'3', name:'Paid Advertising'}]
const header = ['Service Name','Category','Pricing','Base Price','Minimum Price','Maximum Price','Quotation Price','Timeline','Deliverables','Exclusions']
function makeWorkbook(rows, name='Services', withFormula=false) {
  const workbook = xlsx.utils.book_new()
  xlsx.utils.book_append_sheet(workbook, xlsx.utils.aoa_to_sheet([['Worksheet notes']]), 'Instructions')
  const sheet = xlsx.utils.aoa_to_sheet(rows)
  if (withFormula) sheet.D2 = {t:'n', f:'5*20', v:100}
  xlsx.utils.book_append_sheet(workbook, sheet, name)
  return xlsx.write(workbook, {type:'array', bookType:'xlsx'})
}

test('the downloadable CSV template imports both fixed and monthly services as drafts', () => {
  const csv = readFileSync(new URL('../public/templates/services-library-template.csv','file://' + __filename),'utf8')
  const { services, errors } = parseServiceSheet(parseServiceCsv(csv), categories)
  assert.deepEqual(errors, [])
  assert.deepEqual(services.map(s => [s.pricing,s.status,s.basePrice,s.catId]), [['fixed','draft',15000,'1'],['monthly','draft',10000,'3']])
  assert.deepEqual(services[0].exclusions,['Domain renewal','Hosting'])
})

test('CSV handles BOM, quoted commas, escaped quotes, newlines and INR amounts', () => {
  const rows = parseServiceCsv('\uFEFF'+header.join(',')+'\r\n"Launch, ""Plus""",Web Development,Fixed,"₹1,25,000",,,,2 weeks,"Home page\nContact form","Hosting|Ads"\r\n')
  const { services, errors } = parseServiceSheet(rows, categories)
  assert.deepEqual(errors, [])
  assert.equal(services[0].name,'Launch, "Plus"')
  assert.equal(services[0].basePrice, 125000)
  assert.deepEqual(services[0].deliverables,['Home page','Contact form'])
})

test('invalid price, pricing, category, and ranges are rejected by row without blocking valid entries', () => {
  const result = parseServiceSheet([header, ['One','Web Development','Fixed',0], ['Two','Web Development','Hourly',35], ['Three','Not a service category','Fixed',21], ['Four','Web Development','Fixed','12oo'], ['Five','Web Development','Fixed',50,40,30]],categories)
  assert.equal(result.services[0].basePrice,0)
  assert.deepEqual(result.errors.map(e=>e.row),[3,4,5,6])
  assert.match(result.errors[3].message,/cannot exceed/i)
})

test('duplicate rows are reported by normalized name and category', () => {
  const result = parseServiceSheet([header,['My Service','Web Development','Fixed',32],[' MY  SERVICE ','Web Development','Fixed',32],['My Service','Paid Advertising','Monthly',30]],categories)
  assert.deepEqual(result.errors.map(e=>e.row),[3])
  assert.equal(result.services.length,2)
  assert.notEqual(serviceImportKey(result.services[0]),serviceImportKey(result.services[1]))
})

test('missing headers, malformed CSV, and oversized row counts give actionable errors', () => {
  assert.throws(()=>parseServiceSheet([['Name','Category'],['Sample','Web Development']],categories),/Missing columns: Pricing, Base Price/)
  assert.throws(()=>parseServiceCsv('one,two\n"unclosed'),/Unclosed quotes near CSV row 2/)
  assert.throws(()=>parseServiceSheet([header,...Array.from({length:501},(_,i)=>['Service '+i,'Web Development','Fixed',1])],categories),/500 services/)
})

test('Excel import selects the Services sheet, keeps numeric prices, and does not import the instructions sheet', async () => {
  const rows = await readServiceWorkbook(makeWorkbook([header,['Example','Web Development','Monthly',12499.99,'','','', '2 days']]))
  const {services,errors} = parseServiceSheet(rows,categories)
  assert.deepEqual(errors, [])
  assert.equal(services[0].basePrice,12499.99)
  assert.equal(services[0].timeline,'2 days')
})

test('Excel formulas and files mislabeled as .xlsx give clear errors', async () => {
  await assert.rejects(readServiceWorkbook(makeWorkbook([header,['Example','Web Development','Fixed',100]],'Services',true)),/contains formulas/)
  await assert.rejects(readServiceWorkbook(new TextEncoder().encode('Name,Price').buffer),/not an Excel/)
})


test('a partial duplicate update is checked against the current saved range', () => {
  const saved = { priceMin: 12000, priceMax: 20000 }
  assert.throws(() => resolveServiceImportRange({ priceMin: 22000 }, saved), /Minimum Price \(22000\) cannot exceed Maximum Price \(20000\)/)
  assert.throws(() => resolveServiceImportRange({ priceMax: 11000 }, saved), /cannot exceed/)
  assert.deepEqual(resolveServiceImportRange({ priceMin: 18000 }, saved), { priceMin: 18000, priceMax: 20000 })
  assert.deepEqual(resolveServiceImportRange({ priceMin: 0, priceMax: 0 }, saved), { priceMin: 0, priceMax: 0 })
})
