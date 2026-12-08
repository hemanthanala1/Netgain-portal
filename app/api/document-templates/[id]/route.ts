import { authenticateStaffRequest } from '@/lib/ads/server-guard'
import { NextRequest, NextResponse } from 'next/server'
export const dynamic = 'force-dynamic'

import {
  getTemplateById,
  loadStoredTemplates,
  saveStoredTemplates,
  setDefaultTemplate,
  toggleTemplateActive,
  duplicateTemplate,
  removeTemplate
} from '@/lib/document-templates/store'
import { invalidateServerCachePrefix } from '@/lib/server-cache'
import { sanitizeTemplateHtml } from '@/lib/document-templates/html'

export async function GET(
  request: NextRequest,
  { params: paramsPromise }: { params: Promise<{ id: string }> }
) {
  const params = await paramsPromise
  try {
    const template = await getTemplateById(params.id)
    return NextResponse.json(template)
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Template not found' }, { status: 404 })
  }
}

export async function PUT(
  request: NextRequest,
  { params: paramsPromise }: { params: Promise<{ id: string }> }
) {
  const params = await paramsPromise
  const auth = await authenticateStaffRequest(request, 'settings:update')
  if (!auth.user) return auth.errorResponse!
  try {
    const body = await request.json()
    const { action } = body

    if (action === 'set-default') {
      const updated = await setDefaultTemplate(params.id)
      await invalidateServerCachePrefix('doc_templates_')
      return NextResponse.json({ success: true, template: updated })
    }

    if (action === 'toggle-active') {
      const updated = await toggleTemplateActive(params.id, Boolean(body.isActive))
      await invalidateServerCachePrefix('doc_templates_')
      return NextResponse.json({ success: true, template: updated })
    }

    if (action === 'duplicate') {
      const copy = await duplicateTemplate(params.id, body.name)
      await invalidateServerCachePrefix('doc_templates_')
      return NextResponse.json({ success: true, template: copy })
    }

    // Direct edit of custom template details
    const all = await loadStoredTemplates()
    const target = all.find(t => t.id === params.id)
    if (!target) {
      return NextResponse.json({ error: 'Template not found' }, { status: 404 })
    }

    if (target.isSystem && (body.name || body.htmlContent)) {
      return NextResponse.json({ error: 'System templates core definitions cannot be modified.' }, { status: 400 })
    }

    if (body.htmlContent !== undefined && typeof body.htmlContent !== 'string') {
      return NextResponse.json({ error: 'HTML template content must be text.' }, { status: 400 })
    }
    if (typeof body.htmlContent === 'string' && body.htmlContent.length > 1_000_000) {
      return NextResponse.json({ error: 'HTML template files must be smaller than 1 MB.' }, { status: 413 })
    }

    const updatedList = all.map(t => {
      if (t.id === params.id) {
        return {
          ...t,
          name: body.name ? body.name.trim() : t.name,
          description: body.description !== undefined ? body.description.trim() : t.description,
          htmlContent: body.htmlContent !== undefined ? sanitizeTemplateHtml(body.htmlContent) : t.htmlContent,
          version: body.htmlContent !== undefined ? (t.version || 1) + 1 : t.version,
          updatedAt: new Date().toISOString()
        }
      }
      return t
    })

    await saveStoredTemplates(updatedList)
    await invalidateServerCachePrefix('doc_templates_')
    return NextResponse.json({
      success: true,
      template: updatedList.find(t => t.id === params.id)
    })
  } catch (err: any) {
    console.error('[Document Template PUT]', err)
    return NextResponse.json({ error: err.message || 'Failed to update template' }, { status: 400 })
  }
}

export async function DELETE(
  request: NextRequest,
  { params: paramsPromise }: { params: Promise<{ id: string }> }
) {
  const params = await paramsPromise
  const auth = await authenticateStaffRequest(request, 'settings:update')
  if (!auth.user) return auth.errorResponse!
  try {
    const result = await removeTemplate(params.id)
    await invalidateServerCachePrefix('doc_templates_')
    return NextResponse.json(result)
  } catch (err: any) {
    console.error('[Document Template DELETE]', err)
    return NextResponse.json({ error: err.message || 'Failed to remove template' }, { status: 400 })
  }
}
