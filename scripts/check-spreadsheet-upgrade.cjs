const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict')
const ts = require('typescript'), XLSX = require('xlsx')
const parser = {}
vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/ads/excel-parser.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports: parser, require })
for (const bookType of ['xlsx', 'xls', 'xlsm']) {
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([['Summary'], ['Overview']]), 'Summary')
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([['Campaign', 'Spend'], ['Urban Edge', 24999], ['Unicode ₹', 3]]), 'Raw Data')
  const buffer = XLSX.write(workbook, { type: 'buffer', bookType })
  const inspected = parser.inspectWorkbookSheets(buffer)
  assert.equal(inspected.recommendedSheet, 'Raw Data')
  assert.equal(inspected.sheets[1].rowCount, 3)
  const result = parser.parseExcelWorkbook(buffer)
  assert.equal(result.rows[1][1], 24999)
  assert.equal(result.rows[2][0], 'Unicode ₹')
  assert.equal(parser.parseExcelWorkbook(buffer, 'Summary').sheetName, 'Summary')
}
console.log('Spreadsheet regression checks passed: XLSX/XLS/XLSM, sheet selection, numbers and Unicode.')
