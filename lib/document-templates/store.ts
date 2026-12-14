import { supabaseAdmin } from '@/lib/ads/server-guard'
/**
 * Netgain Studio ERP — Document Template Persistent Store & Registry
 * Manages system templates, user-uploaded templates, default selections, and deletion safeguards.
 */

import path from 'path'
import fs from 'fs'
import type { DocumentCategory, DocumentTemplate } from './types'
import { SYSTEM_TEMPLATES } from './defaults'
import { isStudioTemplate } from './studio-layout'
import { isRefreshedClassic, isRetiredPilot, mergeClassicRefresh } from './classic-refresh'

export { SYSTEM_TEMPLATES }

const TEMPLATES_FILE = path.join(process.cwd(), '.nbos-templates.json')

export async function loadStoredTemplates(): Promise<DocumentTemplate[]> {
  if (supabaseAdmin) {
    const { data, error } = await supabaseAdmin.from('document_template_registry').select('templates').eq('id', 'default').maybeSingle()
    if (error) throw new Error('Template storage unavailable. Apply the durable storage migration.')
    if (data) return mergeClassicRefresh(data.templates as DocumentTemplate[])
  } else if (process.env.NODE_ENV === 'production') {
    throw new Error('Durable template storage is required in production')
  }
  // Read legacy files only for explicit migration or local development.
  if (process.env.NODE_ENV !== 'production' && fs.existsSync(TEMPLATES_FILE)) {
    return mergeClassicRefresh(JSON.parse(fs.readFileSync(TEMPLATES_FILE, 'utf8')))
  }
  return mergeClassicRefresh(SYSTEM_TEMPLATES)
}

export async function saveStoredTemplates(templates: DocumentTemplate[]): Promise<void> {
  if (supabaseAdmin) {
    const { error } = await supabaseAdmin.from('document_template_registry').upsert({ id: 'default', templates, updated_at: new Date().toISOString() })
    if (error) throw new Error('Could not save document templates')
    return
  }
  if (process.env.NODE_ENV === 'production') throw new Error('Durable template storage is required in production')
  fs.writeFileSync(TEMPLATES_FILE, JSON.stringify(templates, null, 2), 'utf8')
}

/**
 * Returns all active templates, optionally filtered by category
 */
export async function getAllTemplates(category?: DocumentCategory, includeArchived = false): Promise<DocumentTemplate[]> {
  const all = await loadStoredTemplates()
  return all.filter((t) => {
    if (!includeArchived && (t.archivedAt || isRetiredPilot(t.id))) return false
    if (category && t.category !== category) return false
    return true
  })
}

/**
 * Resolves a template by ID, with robust fallback to category defaults or system defaults
 */
export async function getTemplateById(id: string, category?: DocumentCategory): Promise<DocumentTemplate> {
  const stored = await loadStoredTemplates()
  const all = stored.filter(t => !t.archivedAt)

  // 1. Direct match with an active template (unless generic 'default')
  if (id && id !== 'default' && id !== 'modern') {
    const direct = stored.find((t) => t.id === id && (!category || t.category === category))
    if (direct) return direct
  }

  // 2. Configured category active default
  if (category) {
    const catDefault = all.find((t) => t.category === category && t.isDefault && t.isActive && (!['modern','default'].includes(id) || (!isStudioTemplate(t.id) && !isRefreshedClassic(t.id))))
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
export async function setDefaultTemplate(templateId: string): Promise<DocumentTemplate> {
  const all = await loadStoredTemplates()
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

  await saveStoredTemplates(updated)
  return updated.find((t) => t.id === templateId)!
}

/**
 * Toggles active/inactive state of a template
 */
export async function toggleTemplateActive(templateId: string, isActive: boolean): Promise<DocumentTemplate> {
  const all = await loadStoredTemplates()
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

  await saveStoredTemplates(updated)
  return updated.find((t) => t.id === templateId)!
}

/**
 * Duplicates an existing template
 */
export async function duplicateTemplate(templateId: string, newName?: string): Promise<DocumentTemplate> {
  const all = await loadStoredTemplates()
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
  await saveStoredTemplates(all)
  return copy
}

/**
 * Removes a custom template with strict safety checks (soft deletion)
 */
export async function removeTemplate(templateId: string): Promise<{ success: boolean; message: string }> {
  const all = await loadStoredTemplates()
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

  await saveStoredTemplates(updated)
  return { success: true, message: `Template "${target.name}" has been safely removed.` }
}
