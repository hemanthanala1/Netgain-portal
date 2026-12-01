/**
 * Netgain Ads — Excel Workbook Parser (Server-side)
 * Uses xlsx package to inspect and parse binary spreadsheet workbooks (.xlsx, .xls, .xlsm).
 * Keep in this separate file so client-side components never bundle 'xlsx'.
 */

import * as XLSX from 'xlsx'

export interface WorkbookSheetChoice {
  name: string
  rowCount: number
}

export function inspectWorkbookSheets(buffer: ArrayBuffer | Buffer): {
  sheets: WorkbookSheetChoice[]
  recommendedSheet: string
} {
  const wb = XLSX.read(buffer, { type: 'buffer' })
  const sheets: WorkbookSheetChoice[] = wb.SheetNames.map((name) => {
    const ws = wb.Sheets[name]
    const ref = ws ? ws['!ref'] : undefined
    let rowCount = 0
    if (ref) {
      const range = XLSX.utils.decode_range(ref)
      rowCount = range.e.r - range.s.r + 1
    }
    return { name, rowCount }
  })

  // Recommend sheet with keywords or highest row count
  const match = wb.SheetNames.find((n) => /raw|data|export|ad|campaign/i.test(n))
  const recommendedSheet = match || wb.SheetNames[0] || 'Sheet1'

  return { sheets, recommendedSheet }
}

export function parseExcelWorkbook(
  buffer: ArrayBuffer | Buffer,
  selectedSheet?: string
): { sheetName: string; rows: (string | number)[][] } {
  const wb = XLSX.read(buffer, { type: 'buffer', cellDates: true })
  const sheetName =
    selectedSheet && wb.SheetNames.includes(selectedSheet)
      ? selectedSheet
      : wb.SheetNames.find((n) => /raw|data|export/i.test(n)) || wb.SheetNames[0]

  if (!sheetName || !wb.Sheets[sheetName]) {
    throw new Error('No readable worksheets found in this Excel workbook.')
  }

  const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], {
    header: 1,
    raw: true,
    defval: ''
  }) as (string | number)[][]

  return { sheetName, rows }
}
