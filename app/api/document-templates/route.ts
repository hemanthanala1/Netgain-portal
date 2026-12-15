import { authenticateStaffRequest } from '@/lib/ads/server-guard'
import { NextRequest, NextResponse } from 'next/server'
export const dynamic = 'force-dynamic'

import { loadStoredTemplates, saveStoredTemplates } from '@/lib/document-templates/store'
import type { DocumentCategory, DocumentTemplate } from '@/lib/document-templates/types'
import { getOrSetServerCache, invalidateServerCachePrefix } from '@/lib/server-cache'
import { sanitizeTemplateHtml } from '@/lib/document-templates/html'

const VALID_CATEGORIES: DocumentCategory[] = ['Quotation', 'Invoice', 'SOW', 'Agreement']

/**
 * GET /api/document-templates
 * Query params: ?category=Quotation
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const categoryParam = searchParams.get('category') as DocumentCategory | null
    const category = categoryParam && VALID_CATEGORIES.includes(categoryParam) ? categoryParam : undefined

    const payload = await getOrSetServerCache(`doc_templates_${category || 'all'}`, 30, async () => {
      const registry = await loadStoredTemplates()
      const templates = registry.filter(t => !t.archivedAt && (!category || category === t.category))
      const all = registry.filter(t => !t.archivedAt && t.isActive)
      const defaults: Record<string, string> = {
        Quotation: all.find(t => t.category === 'Quotation' && t.isDefault)?.id || 'ng4-quotation-netgain',
        Invoice: all.find(t => t.category === 'Invoice' && t.isDefault)?.id || 'ng4-invoice-netgain',
        SOW: all.find(t => t.category === 'SOW' && t.isDefault)?.id || 'ng4-sow-netgain',
        Agreement: all.find(t => t.category === 'Agreement' && t.isDefault)?.id || 'ng4-agreement-netgain'
      }
      return { templates, defaults }
    })

    return NextResponse.json(payload, {
      headers: {
        'Cache-Control': 'private, max-age=15, stale-while-revalidate=60',
      },
    })
  } catch (err: any) {
    console.error('[Document Templates API GET]', err)
    return NextResponse.json({ error: err.message || 'Failed to fetch templates' }, { status: 500 })
  }
}

/**
 * POST /api/document-templates
 * Upload / create a new custom template
 */
export async function POST(request: NextRequest) {
  const auth = await authenticateStaffRequest(request, 'settings:update')
  if (!auth.user) return auth.errorResponse!
  try {
    const body = await request.json()
    const { name, category, description, htmlContent, isDefault, isActive = true } = body

    if (!name || typeof name !== 'string' || !name.trim()) {
      return NextResponse.json({ error: 'Template name is required' }, { status: 400 })
    }

    if (!category || !VALID_CATEGORIES.includes(category)) {
      return NextResponse.json({ error: `Category must be one of: ${VALID_CATEGORIES.join(', ')}` }, { status: 400 })
    }

    if (htmlContent !== undefined && typeof htmlContent !== 'string') {
      return NextResponse.json({ error: 'HTML template content must be text.' }, { status: 400 })
    }
    if (typeof htmlContent === 'string' && htmlContent.length > 1_000_000) {
      return NextResponse.json({ error: 'HTML template files must be smaller than 1 MB.' }, { status: 413 })
    }

    const sanitizedHtml = htmlContent ? sanitizeTemplateHtml(htmlContent) : undefined
    const all = await loadStoredTemplates()

    const newId = `tpl_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`
    const now = new Date().toISOString()

    const newTemplate: DocumentTemplate = {
      id: newId,
      name: name.trim(),
      category,
      description: description?.trim() || undefined,
      isSystem: false,
      isActive: Boolean(isActive),
      isDefault: Boolean(isDefault),
      htmlContent: sanitizedHtml,
      version: 1,
      createdAt: now,
      updatedAt: now
    }

    // If marked as default, unset other defaults in category
    if (newTemplate.isDefault) {
      all.forEach((t) => {
        if (t.category === category) {
          t.isDefault = false
        }
      })
    }

    all.push(newTemplate)
    await saveStoredTemplates(all)
    await invalidateServerCachePrefix('doc_templates_')

    return NextResponse.json({
      success: true,
      template: newTemplate
    }, { status: 201 })
  } catch (err: any) {
    console.error('[Document Templates API POST]', err)
    return NextResponse.json({ error: err.message || 'Failed to create template' }, { status: 500 })
  }
}
