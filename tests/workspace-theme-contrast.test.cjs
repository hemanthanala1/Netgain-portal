const assert = require('node:assert/strict')
const fs = require('node:fs')
const { test } = require('node:test')
const postcss = require('postcss')
const tailwind = require('tailwindcss')
const loadConfig = require('tailwindcss/loadConfig')

test('light-theme text does not use the configurable accent color used by fills', async () => {
  const config = loadConfig(require('node:path').resolve('tailwind.config.ts'))
  const input = fs.readFileSync('app/globals.css', 'utf8')
  const result = await postcss([tailwind({
    ...config,
    content: [{ raw: '<p class="dark text-primary bg-primary text-primary-foreground"></p>', extension: 'html' }],
  })]).process(input, { from: 'app/globals.css' })
  assert.match(result.css, /:root\s*\{[^}]*--primary-ink:\s*var\(--foreground\)/)
  assert.match(result.css, /\.dark\s*\{[^}]*--primary-ink:\s*var\(--primary\)/)
  assert.match(result.css, /\.text-primary\s*\{[^}]*color:\s*hsl\(var\(--primary-ink\)/)
  assert.match(result.css, /\.bg-primary\s*\{[^}]*background-color:\s*hsl\(var\(--primary\)/)
  assert.match(result.css, /\.text-primary-foreground\s*\{[^}]*color:\s*hsl\(var\(--primary-foreground\)/)
})

test('Project Workspace hides the Live indicator but keeps realtime updates', () => {
  const source = fs.readFileSync('app/(dashboard)/projects/page.tsx', 'utf8')
  assert.doesNotMatch(source, /realtimeConnected|setRealtimeConnected/)
  assert.match(source, /\.channel\('admin-projects-realtime'\)[\s\S]*?\.on\('postgres_changes',[^\n]*reloadProjects\(\)\)[\s\S]*?\.subscribe\(\)/)
  assert.match(source, /className="[^"]*text-card-foreground[^"]*"\>\{projBudget > 0/)
  assert.match(source, /className="[^"]*\btext-orchid\b[^"]*"\>\s*<ExternalLink[^>]*\/>View Invoices/)
})
