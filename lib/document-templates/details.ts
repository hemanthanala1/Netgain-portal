import type { DocumentCategory } from './types'

// Keep optional sections as readable headings in the existing custom_terms
// field so they survive export and don't need a database migration.
export const headings = {
  Quotation: ['Overview','Timeline','Exclusions'],
  SOW: ['Acceptance criteria','Client responsibilities','Netgain responsibilities','Assumptions and dependencies','Change requests','Handover','Post-launch support'],
  Agreement: ['Project','Responsibilities','Third-party expenses','Handover','Renewal terms'],
  Invoice: ['Agreement reference','Billing type','Billing period','Purchase order'],
}
export function readDetails(category:DocumentCategory, text = '') {
  const values:Record<string,string> = {Terms:''}
  let key = 'Terms'
  for (const line of text.split('\n')) {
    if (line.startsWith('## ') && headings[category].includes(line.slice(3))) {
      key = line.slice(3)
      values[key] = ''
    } else values[key] += (values[key] ? '\n' : '') + line
  }
  return values
}

export function writeDetails(category:DocumentCategory, values: Record<string,string>) {
  return [values.Terms,...headings[category].filter(k=>values[k]).map(k=>'## '+k+'\n'+values[k])].filter(Boolean).join('\n')
}
