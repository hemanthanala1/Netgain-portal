const assert = require('node:assert/strict')
const { test } = require('node:test')
const fs = require('node:fs')
const path = require('node:path')

test('native file inputs in either portal have the shared upload animation', () => {
  const missing = []
  for (const directory of ['app', 'components']) {
    for (const file of fs.readdirSync(directory, { recursive: true })) {
      if (!/\.[jt]sx$/.test(file)) continue
      const filename = path.join(directory, file)
      const source = fs.readFileSync(filename, 'utf8')
      if (/\btype\s*=\s*\{?\s*['"]file['"]/.test(source) && !/<UploadMotion\b/.test(source)) {
        missing.push(filename)
      }
    }
  }
  assert.deepEqual(missing, [], 'Use FileUpload or UploadPicker for new file controls: ' + missing.join(', '))
})
