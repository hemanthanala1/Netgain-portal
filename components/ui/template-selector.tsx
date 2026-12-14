'use client'

import React, { useState, useEffect, useRef } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Eye, CheckCircle2 } from 'lucide-react'
import { SYSTEM_TEMPLATES } from '@/lib/document-templates/defaults'
import { getCachedData, setCachedData } from '@/lib/data-cache'

import { CLASSIC_REFRESH_TEMPLATES, classicDraftTemplate, isRetiredPilot } from '@/lib/document-templates/classic-refresh'

export type TemplateId = 'modern' | 'corporate' | 'minimal' | 'elegant' | string

interface TemplateItem {
  id: TemplateId
  name: string
  description: string
  bg: string
  accent: string
  text: string
  cardBg: string
  border: string
  badge: string
  isDefault?: boolean
}

const FALLBACK_TEMPLATES: TemplateItem[] = [
  {
    id: 'modern',
    name: 'Professional Modern',
    description: 'Dark elegant theme with gold accents. Premium look for high-value clients.',
    bg: '#0A1612',
    accent: '#D4AF37',
    text: '#F8FAFC',
    cardBg: '#12241D',
    border: '#1E3A2F',
    badge: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
  },
  {
    id: 'corporate',
    name: 'Corporate Blue',
    description: 'Clean white & navy blue. Formal, trust-building layout for enterprises.',
    bg: '#FFFFFF',
    accent: '#1E3A5F',
    text: '#0F172A',
    cardBg: '#F1F5F9',
    border: '#CBD5E1',
    badge: 'bg-blue-500/15 text-blue-600 border-blue-500/30',
  },
  {
    id: 'minimal',
    name: 'Minimal Clean',
    description: 'Pure white with subtle grey tones. Clean, distraction-free presentation.',
    bg: '#FFFFFF',
    accent: '#111827',
    text: '#374151',
    cardBg: '#FAFAFA',
    border: '#E5E7EB',
    badge: 'bg-gray-500/15 text-gray-600 border-gray-500/30',
  },
  {
    id: 'elegant',
    name: 'Executive Agreement',
    description: 'Warm cream with deep forest green. Sophisticated, boutique-agency feel.',
    bg: '#FEFDF8',
    accent: '#1A3D2B',
    text: '#1C1917',
    cardBg: '#F5F0E8',
    border: '#D6CFC0',
    badge: 'bg-emerald-500/15 text-emerald-700 border-emerald-500/30',
  },
]

interface TemplateSelectorProps {
  value: TemplateId
  onChange: (id: TemplateId) => void
  onPreview?: (id: TemplateId) => void
  disabled?: boolean
  category?: 'Quotation' | 'Invoice' | 'SOW' | 'Agreement'
}

function mapRawTemplate(t: any): TemplateItem {
  const isGreen = t.category === 'Invoice' || t.category === 'Agreement'
  const accent = t.accentColor || (isGreen ? '#15945b' : '#2478ed')
  const bg = t.bgBannerColor || (isGreen ? '#eaf8f0' : '#eaf3ff')
  return {
    id: t.id,
    name: t.name,
    description: t.description || 'Configured document template.',
    bg,
    accent,
    text: '#1e293b',
    cardBg: '#ffffff',
    border: '#dce3ec',
    badge: isGreen ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' : 'bg-blue-500/15 text-blue-400 border-blue-500/30',
    isDefault: Boolean(t.isDefault)
  }
}

function getCategoryFallbackItems(category?: 'Quotation' | 'Invoice' | 'SOW' | 'Agreement'): TemplateItem[] {
  if (!category) return SYSTEM_TEMPLATES.filter(t => t.isActive).map(mapRawTemplate)
  return SYSTEM_TEMPLATES.filter(t => t.category === category && t.isActive).map(mapRawTemplate)
}

interface CachedTemplateBundle {
  items: TemplateItem[]
  defaultId: string | null
}

export function TemplateSelector({ value, onChange, onPreview, disabled, category }: TemplateSelectorProps) {
  const cacheKey = `doc_templates_${category || 'all'}`
  const initialCached = getCachedData<CachedTemplateBundle>(cacheKey)

  const [items, setItems] = useState<TemplateItem[]>(() => {
    if (initialCached?.items?.length) return initialCached.items
    return getCategoryFallbackItems(category)
  })
  const [defaultId, setDefaultId] = useState<string | null>(() => {
    if (initialCached?.defaultId) return initialCached.defaultId
    const fallback = getCategoryFallbackItems(category)
    return fallback.find(t => t.isDefault)?.id || fallback[0]?.id || null
  })
  const [loading, setLoading] = useState<boolean>(() => !initialCached?.items?.length)
  const valueRef = useRef(value)
  const onChangeRef = useRef(onChange)
  useEffect(() => {
    valueRef.current = value
    onChangeRef.current = onChange
  }, [value, onChange])

  useEffect(() => {
    let isMounted = true
    const cached = getCachedData<CachedTemplateBundle>(cacheKey)
    if (cached?.items?.length) {
      queueMicrotask(() => {
        if (!isMounted) return
        setItems(cached.items)
        setDefaultId(cached.defaultId)
        setLoading(false)
      })
    }

    const fetchTemplates = async () => {
      try {
        const url = category ? `/api/document-templates?category=${category}` : '/api/document-templates'
        const res = await fetch(url)
        if (!res.ok) return
        const data = await res.json()
        if (data.templates && Array.isArray(data.templates) && isMounted) {
          const categoryDefault = category && data.defaults ? data.defaults[category] : null
          setDefaultId(categoryDefault)

          const mapped: TemplateItem[] = data.templates
            .filter((t: any) => t.isActive !== false && !t.archivedAt && !isRetiredPilot(t.id))
            .map(mapRawTemplate)

          if (mapped.length > 0) {
            setItems(mapped)
            setCachedData<CachedTemplateBundle>(cacheKey, { items: mapped, defaultId: categoryDefault })
            const currVal = valueRef.current
            const existsInActive = mapped.some(t => t.id === currVal) || CLASSIC_REFRESH_TEMPLATES.some(t => t.id === currVal)
            if ((!currVal || currVal === 'modern' || currVal === 'default' || !existsInActive)) {
              const nextDefault = category ? classicDraftTemplate(category, categoryDefault || undefined) : (categoryDefault || mapped.find(t => t.isDefault)?.id || mapped[0].id)
              onChangeRef.current(nextDefault)
            }
          }
        }
      } catch (e) {
        // Retain category-filtered fallback gracefully
      } finally {
        if (isMounted) setLoading(false)
      }
    }

    fetchTemplates()
    return () => { isMounted = false }
  }, [category, cacheKey])

  if (loading && items.length === 0) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {[0, 1].map((idx) => (
          <div key={idx} className="h-36 rounded-xl border border-border bg-muted/40 animate-pulse" />
        ))}
      </div>
    )
  }

  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {[...items, ...CLASSIC_REFRESH_TEMPLATES.filter(t => t.category === category && !items.some(item => item.id === t.id)).map(mapRawTemplate)]
          .filter(t => !isRetiredPilot(t.id) || t.id === value)
          .map((t) => {
          const isSelected = value === t.id
            || (t.isDefault && (!value || value === 'default'))
            || (t.id === defaultId && (!value || value === 'default'))

          return (
            <Card
              key={t.id}
              className={[
                'relative flex flex-col gap-0 rounded-xl border text-left transition-all duration-200 overflow-hidden shadow-none',
                'hover:shadow-md',
                isSelected
                  ? 'border-primary shadow-[0_0_0_2px_rgba(212,175,55,0.25)] ring-1 ring-primary/30'
                  : 'border-border hover:border-border/80',
                disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer',
              ].join(' ')}
            >
              <Button
                type="button"
                variant="ghost"
                aria-label={`Select ${t.name}`}
                aria-pressed={isSelected}
                disabled={disabled}
                onClick={() => onChange(t.id)}
                className="absolute inset-0 z-10 h-full w-full rounded-xl p-0 opacity-0 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                <span className="sr-only">Select {t.name}</span>
              </Button>
              {/* Mini document preview thumbnail */}
              <div
                className="w-full h-16 relative flex-shrink-0"
                style={{ backgroundColor: t.bg, borderBottom: `2px solid ${t.accent}` }}
              >
                {/* Header bar */}
                <div
                  className="absolute top-0 left-0 right-0 h-5 flex items-center justify-between px-2.5"
                  style={{ backgroundColor: t.bg, borderBottom: `1px solid ${t.border}` }}
                >
                  <div className="h-2 w-12 rounded" style={{ backgroundColor: t.accent, opacity: 0.9 }} />
                  <div className="h-1.5 w-8 rounded" style={{ backgroundColor: t.accent, opacity: 0.4 }} />
                </div>
                {/* Content rows */}
                <div className="absolute top-7 left-2.5 right-2.5 space-y-1">
                  <div className="flex gap-1.5">
                    <div className="h-1 rounded" style={{ width: '55%', backgroundColor: t.accent, opacity: 0.3 }} />
                    <div className="h-1 rounded" style={{ width: '30%', backgroundColor: t.accent, opacity: 0.15 }} />
                  </div>
                  <div className="h-1 rounded" style={{ width: '75%', backgroundColor: t.text, opacity: 0.15 }} />
                </div>
                {/* Selected checkmark */}
                {isSelected && (
                  <div className="absolute top-1.5 right-1.5 bg-primary text-primary-foreground rounded-full p-0.5 shadow-sm">
                    <CheckCircle2 className="h-3 w-3" />
                  </div>
                )}
              </div>

              {/* Info section */}
              <div className="p-2.5 bg-card flex flex-col gap-1 flex-1">
                <div className="flex items-center justify-between gap-1">
                  <p className="text-[11px] font-semibold text-foreground leading-tight truncate">{t.name}</p>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    {t.isDefault && (
                      <Badge className="text-[8px] px-1 py-0 h-3.5 bg-gold text-gold-foreground font-extrabold border-0">
                        DEFAULT
                      </Badge>
                    )}
                    {isSelected && (
                      <Badge className="text-[8px] px-1.5 py-0 h-4 bg-primary/15 text-primary border border-primary/30">
                        Active
                      </Badge>
                    )}
                  </div>
                </div>
                <p className="text-[10px] text-muted-foreground leading-tight line-clamp-2">{t.description}</p>
                {onPreview && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="relative z-20 h-6 text-[10px] px-2 mt-1 gap-1 text-muted-foreground hover:text-foreground w-fit"
                    onClick={(e) => { e.stopPropagation(); onPreview(t.id) }}
                    disabled={disabled}
                  >
                    <Eye className="h-3 w-3" />
                    Preview
                  </Button>
                )}
              </div>
            </Card>
          )
        })}
      </div>
    </div>
  )
}

export { FALLBACK_TEMPLATES as TEMPLATES }
