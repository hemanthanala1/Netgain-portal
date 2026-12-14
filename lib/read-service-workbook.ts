import { MAX_SERVICE_ROWS, MAX_SERVICE_SHEET_BYTES } from './service-sheet-import'

export async function readServiceWorkbook(input: ArrayBuffer) {
  if (input.byteLength > MAX_SERVICE_SHEET_BYTES) throw new Error('Excel files must be 2 MB or smaller.')
  const signature = new Uint8Array(input.slice(0, 4))
  if (signature.length !== 4 || signature[0] !== 0x50 || signature[1] !== 0x4b || signature[2] !== 3 || signature[3] !== 4) {
    throw new Error('This is not an Excel .xlsx workbook. Save it as .xlsx or upload it as CSV.')
  }
  const { read, utils } = await import('xlsx')
  const workbook = read(input, { type: 'array', sheetRows: MAX_SERVICE_ROWS + 12, cellFormula: true })
  const name = workbook.SheetNames.find(name => name.trim().toLowerCase() === 'services') ?? workbook.SheetNames[0]
  const sheet = workbook.Sheets[name]
  if (!sheet?.['!ref']) throw new Error('The workbook does not contain a Services sheet with data.')
  const range = utils.decode_range(sheet['!fullref'] ?? sheet['!ref'])
  if (range.e.c >= 40 || range.e.r >= MAX_SERVICE_ROWS + 12) throw new Error('Use the template and keep the sheet within 500 services and 40 columns.')
  if (Object.entries(sheet).some(([key, cell]) => !key.startsWith('!') && cell?.f)) {
    throw new Error('The Services sheet contains formulas. Copy and paste values before uploading.')
  }
  return utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: '', blankrows: true, range: {s:{r:0,c:0},e:range.e} })
}
