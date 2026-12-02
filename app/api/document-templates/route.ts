import { NextRequest, NextResponse } from 'next/server'
export const dynamic = 'force-dynamic'

import { getAllTemplates, loadStoredTemplates, saveStoredTemplates } from '@/lib/document-templates/store'
import type { DocumentCategory, DocumentTemplate } from '@/lib/document-templates/types'
import { getOrSetServerCache, invalidateServerCachePrefix } from '@/lib/server-cache'

const VALID_CATEGORIES: DocumentCategory[] = ['Quotation', 'Invoice', 'SOW', 'Agreement']

// Simple HTML sanitizer to strip dangerous script tags and event handlers
function sanitizeHtml(html: string): string {
  if (!html) return ''
  return html
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/\bon\w+\s*=\s*(["']).*?\1/gi, '')
    .replace(/\bon\w+\s*=\s*[^>\s]+/gi, '')
    .replace(/javascript:/gi, '')
}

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
      const templates = getAllTemplates(category)
      const all = loadStoredTemplates().filter(t => !t.archivedAt && t.isActive)
      const defaults: Record<string, string> = {
        Quotation: all.find(t => t.category === 'Quotation' && t.isDefault)?.id || 'quotation-classic-blue',
        Invoice: all.find(t => t.category === 'Invoice' && t.isDefault)?.id || 'invoice-upi-payment',
        SOW: all.find(t => t.category === 'SOW' && t.isDefault)?.id || 'sow-professional',
        Agreement: all.find(t => t.category === 'Agreement' && t.isDefault)?.id || 'agreement-standard'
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
  try {
    const body = await request.json()
    const { name, category, description, htmlContent, isDefault, isActive = true } = body

    if (!name || typeof name !== 'string' || !name.trim()) {
      return NextResponse.json({ error: 'Template name is required' }, { status: 400 })
    }

    if (!category || !VALID_CATEGORIES.includes(category)) {
      return NextResponse.json({ error: `Category must be one of: ${VALID_CATEGORIES.join(', ')}` }, { status: 400 })
    }

    const sanitizedHtml = htmlContent ? sanitizeHtml(htmlContent) : undefined
    const all = loadStoredTemplates()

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
    saveStoredTemplates(all)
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
