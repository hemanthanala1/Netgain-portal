import fs from 'fs'
import path from 'path'
import puppeteer from 'puppeteer-core'
import chromium from '@sparticuz/chromium'
import { sanitizeTemplateHtml } from './html'

// Render in a fresh browser without credentials, scripts, or network/file access.
export async function renderHtmlPdf(html: string): Promise<Buffer> {
  if (Buffer.byteLength(html, 'utf8') > 5_000_000) throw new Error('HTML template is too large to render')
  const local = process.env.PDF_CHROME_EXECUTABLE_PATH || (process.platform === 'win32'
    ? ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(p => fs.existsSync(p)) : undefined)
  const browser = await puppeteer.launch({
    executablePath: local || await chromium.executablePath(),
    args: local ? ['--disable-extensions', '--disable-background-networking'] : chromium.args,
    headless: true, timeout: 20_000,
  })
  try {
    const page = await browser.newPage()
    page.setDefaultTimeout(15_000)
    await page.setJavaScriptEnabled(false)
    await page.setRequestInterception(true)
    const blockedAssets = new Set<string>()
    page.on('request', request => {
      if (request.url().startsWith('data:') || request.url() === 'about:blank') void request.continue()
      else {
        if (['image', 'stylesheet'].includes(request.resourceType())) blockedAssets.add(request.resourceType())
        void request.abort()
      }
    })
    await page.emulateMediaType('print')
    await page.setContent(sanitizeTemplateHtml(html), { waitUntil: 'load', timeout: 15_000 })
    const font = (name: string) => fs.readFileSync(path.join(process.cwd(), 'public/fonts', name)).toString('base64')
    await page.addStyleTag({ content: `@font-face{font-family:PortalPdf;src:url(data:font/ttf;base64,${font('NotoSans-Regular.ttf')})} @font-face{font-family:PortalPdf;src:url(data:font/ttf;base64,${font('NotoSans-Bold.ttf')});font-weight:700} body{font-family:PortalPdf,sans-serif} *{-webkit-print-color-adjust:exact;print-color-adjust:exact} img{max-width:100%} tr,.portal-signature{break-inside:avoid} h1,h2,h3{break-after:avoid}` })
    await page.evaluate(async () => { await document.fonts.ready })
    if (blockedAssets.size) throw new Error('Custom PDF templates must embed images and CSS; external asset requests are disabled')
    return Buffer.from(await page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true, margin: { top: '12mm', bottom: '12mm', left: '12mm', right: '12mm' }, timeout: 20_000 }))
  } finally { await browser.close() }
}
