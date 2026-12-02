'use client'

import React, { useState, useEffect } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Eye, CheckCircle2, Star } from 'lucide-react'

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

export function TemplateSelector({ value, onChange, onPreview, disabled, category }: TemplateSelectorProps) {
  const [items, setItems] = useState<TemplateItem[]>(FALLBACK_TEMPLATES)
  const [defaultId, setDefaultId] = useState<string | null>(null)

  useEffect(() => {
    let isMounted = true
    const fetchTemplates = async () => {
      try {
        const url = category ? `/api/document-templates?category=${category}` : '/api/document-templates'
        const res = await fetch(url)
        if (!res.ok) return
        const data = await res.json()
        if (data.templates && Array.isArray(data.templates) && data.templates.length > 0 && isMounted) {
          const categoryDefault = category && data.defaults ? data.defaults[category] : null
          setDefaultId(categoryDefault)

          const mapped: TemplateItem[] = data.templates
            .filter((t: any) => t.isActive)
            .map((t: any) => {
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
            })

          if (mapped.length > 0) {
            setItems(mapped)
            // If current value is generic 'modern' or empty, auto-sync to category default if available
            if ((!value || value === 'modern') && categoryDefault) {
              onChange(categoryDefault)
            }
          }
        }
      } catch (e) {
        // Fallback gracefully to default items
      }
    }

    fetchTemplates()
    return () => { isMounted = false }
  }, [category])

  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {items.map((t) => {
          const isSelected = value === t.id
            || (t.isDefault && (!value || value === 'default'))
            || (t.id === defaultId && (!value || value === 'default'))

          return (
            <Card
              key={t.id}
              role="button"
              tabIndex={disabled ? -1 : 0}
              onClick={() => !disabled && onChange(t.id)}
              onKeyDown={(e) => {
                if (!disabled && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault()
                  onChange(t.id)
                }
              }}
              className={[
                'relative flex flex-col gap-0 rounded-xl border text-left transition-all duration-200 overflow-hidden shadow-none',
                'hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                isSelected
                  ? 'border-[#D4AF37] shadow-[0_0_0_2px_rgba(212,175,55,0.25)] ring-1 ring-[#D4AF37]/30'
                  : 'border-border hover:border-border/80',
                disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer',
              ].join(' ')}
            >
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
                  <div className="absolute top-1.5 right-1.5 bg-[#D4AF37] text-black rounded-full p-0.5 shadow-sm">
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
                      <Badge className="text-[8px] px-1 py-0 h-3.5 bg-gold text-black font-extrabold border-0">
                        DEFAULT
                      </Badge>
                    )}
                    {isSelected && (
                      <Badge className="text-[8px] px-1.5 py-0 h-4 bg-[#D4AF37]/15 text-[#D4AF37] border border-[#D4AF37]/30">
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
                    className="h-6 text-[10px] px-2 mt-1 gap-1 text-muted-foreground hover:text-foreground w-fit"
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
