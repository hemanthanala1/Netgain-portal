/**
 * Netgain Studio ERP — Document Template Persistent Store & Registry
 * Manages system templates, user-uploaded templates, default selections, and deletion safeguards.
 */

import path from 'path'
import fs from 'fs'
import type { DocumentCategory, DocumentTemplate } from './types'

const TEMPLATES_FILE = path.join(process.cwd(), '.nbos-templates.json')

export const SYSTEM_TEMPLATES: DocumentTemplate[] = [
  {
    id: 'quotation-classic-blue',
    name: 'Quotation — Classic Blue',
    category: 'Quotation',
    description: 'Executive two-column header with Netgain brand blue accents, structured line items table, and payment schedule.',
    isSystem: true,
    isActive: true,
    isDefault: true,
    accentColor: '#2478ed',
    bgBannerColor: '#eaf3ff',
    version: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  },
  {
    id: 'quotation-minimal',
    name: 'Quotation — Minimal',
    category: 'Quotation',
    description: 'Clean monochrome layout with high-contrast typography and distraction-free deliverables breakdown.',
    isSystem: true,
    isActive: true,
    isDefault: false,
    accentColor: '#1e293b',
    bgBannerColor: '#f8fafc',
    version: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  },
  {
    id: 'invoice-upi-payment',
    name: 'Invoice — UPI Payment',
    category: 'Invoice',
    description: 'Official tax invoice featuring scannable UPI QR code payment, verified payee details, totals banner, and amount in words.',
    isSystem: true,
    isActive: true,
    isDefault: true,
    accentColor: '#15945b',
    bgBannerColor: '#eaf8f0',
    version: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  },
  {
    id: 'invoice-classic-blue',
    name: 'Invoice — Classic Blue',
    category: 'Invoice',
    description: 'Corporate blue billing statement with bank wire transfer details and structured invoice itemization.',
    isSystem: true,
    isActive: true,
    isDefault: false,
    accentColor: '#2478ed',
    bgBannerColor: '#eaf3ff',
    version: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  },
  {
    id: 'sow-professional',
    name: 'SOW — Professional',
    category: 'SOW',
    description: 'Comprehensive Scope of Work detailing project overview, itemized deliverables, timeline, and client responsibilities.',
    isSystem: true,
    isActive: true,
    isDefault: true,
    accentColor: '#2478ed',
    bgBannerColor: '#eaf3ff',
    version: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  },
  {
    id: 'agreement-standard',
    name: 'Agreement — Standard',
    category: 'Agreement',
    description: 'Formal Master Services Agreement with numbered legal clauses, deliverables scope, payment terms, and mutual execution signature blocks.',
    isSystem: true,
    isActive: true,
    isDefault: true,
    accentColor: '#15945b',
    bgBannerColor: '#eaf8f0',
    version: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  }
]

export function loadStoredTemplates(): DocumentTemplate[] {
  try {
    if (fs.existsSync(TEMPLATES_FILE)) {
      const content = fs.readFileSync(TEMPLATES_FILE, 'utf-8')
      const parsed = JSON.parse(content)
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed
      }
    }
  } catch (err) {
    console.warn('[Template Store] Could not read templates file, falling back to defaults:', err)
  }

  // Initialize file with defaults if missing
  saveStoredTemplates(SYSTEM_TEMPLATES)
  return [...SYSTEM_TEMPLATES]
}

export function saveStoredTemplates(templates: DocumentTemplate[]): void {
  try {
    fs.writeFileSync(TEMPLATES_FILE, JSON.stringify(templates, null, 2), 'utf-8')
  } catch (err) {
    console.error('[Template Store] Error writing templates file:', err)
  }
}

/**
 * Returns all active templates, optionally filtered by category
 */
export function getAllTemplates(category?: DocumentCategory, includeArchived = false): DocumentTemplate[] {
  const all = loadStoredTemplates()
  return all.filter((t) => {
    if (!includeArchived && t.archivedAt) return false
    if (category && t.category !== category) return false
    return true
  })
}

/**
 * Resolves a template by ID, with robust fallback to category defaults or system defaults
 */
export function getTemplateById(id: string, category?: DocumentCategory): DocumentTemplate {
  const all = loadStoredTemplates().filter(t => !t.archivedAt)

  // 1. Direct match with an active template (unless generic 'default')
  if (id && id !== 'default' && id !== 'modern') {
    const direct = all.find((t) => t.id === id)
    if (direct && direct.isActive) return direct
  }

  // 2. Configured category active default
  if (category) {
    const catDefault = all.find((t) => t.category === category && t.isDefault && t.isActive)
    if (catDefault) return catDefault
  }

  // 3. Legacy alias mapping (modern -> classic-blue / upi, etc.)
  if (id === 'modern') {
    const matched = all.find(t => t.id === (category === 'Invoice' ? 'invoice-upi-payment' : category === 'Agreement' ? 'agreement-standard' : 'quotation-classic-blue'))
    if (matched) return matched
  }
  if (id === 'minimal') {
    const matched = all.find(t => t.id === 'quotation-minimal')
    if (matched) return matched
  }
  if (id === 'corporate' || id === 'elegant') {
    const matched = all.find(t => t.id === (category === 'Invoice' ? 'invoice-classic-blue' : 'quotation-classic-blue'))
    if (matched) return matched
  }

  // 4. Any active template in category
  if (category) {
    const firstActiveInCat = all.find((t) => t.category === category && t.isActive)
    if (firstActiveInCat) return firstActiveInCat
  }

  // 5. Overall fallback to first system template
  return SYSTEM_TEMPLATES[0]
}

/**
 * Sets a specific template as default for its category and unsets previous defaults
 */
export function setDefaultTemplate(templateId: string): DocumentTemplate {
  const all = loadStoredTemplates()
  const target = all.find((t) => t.id === templateId)
  if (!target) throw new Error('Template not found')

  const updated = all.map((t) => {
    if (t.category === target.category) {
      return {
        ...t,
        isDefault: t.id === templateId,
        updatedAt: new Date().toISOString()
      }
    }
    return t
  })

  saveStoredTemplates(updated)
  return updated.find((t) => t.id === templateId)!
}

/**
 * Toggles active/inactive state of a template
 */
export function toggleTemplateActive(templateId: string, isActive: boolean): DocumentTemplate {
  const all = loadStoredTemplates()
  const target = all.find((t) => t.id === templateId)
  if (!target) throw new Error('Template not found')

  if (!isActive && target.isDefault) {
    throw new Error('Cannot deactivate the default template for this category. Designate another default first.')
  }

  const updated = all.map((t) => {
    if (t.id === templateId) {
      return {
        ...t,
        isActive,
        updatedAt: new Date().toISOString()
      }
    }
    return t
  })

  saveStoredTemplates(updated)
  return updated.find((t) => t.id === templateId)!
}

/**
 * Duplicates an existing template
 */
export function duplicateTemplate(templateId: string, newName?: string): DocumentTemplate {
  const all = loadStoredTemplates()
  const source = all.find((t) => t.id === templateId)
  if (!source) throw new Error('Source template not found')

  const newId = `tpl_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`
  const copy: DocumentTemplate = {
    ...source,
    id: newId,
    name: newName || `${source.name} (Copy)`,
    isSystem: false,
    isDefault: false,
    isActive: true,
    version: 1,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    archivedAt: null
  }

  all.push(copy)
  saveStoredTemplates(all)
  return copy
}

/**
 * Removes a custom template with strict safety checks (soft deletion)
 */
export function removeTemplate(templateId: string): { success: boolean; message: string } {
  const all = loadStoredTemplates()
  const target = all.find((t) => t.id === templateId)
  if (!target) throw new Error('Template not found')

  if (target.isSystem) {
    throw new Error('System templates are required by the ERP core and cannot be deleted.')
  }

  if (target.isDefault) {
    throw new Error('Cannot remove the active default template. Please assign another default template before removing.')
  }

  // Soft delete / archive
  const updated = all.map((t) => {
    if (t.id === templateId) {
      return {
        ...t,
        isActive: false,
        archivedAt: new Date().toISOString()
      }
    }
    return t
  })

  saveStoredTemplates(updated)
  return { success: true, message: `Template "${target.name}" has been safely removed.` }
}
