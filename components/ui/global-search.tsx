'use client'

import * as React from 'react'
import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { Input } from './input'
import { Button } from './button'
import { Badge } from './badge'
import { ScrollArea } from './scroll-area'
import { Popover, PopoverAnchor, PopoverContent } from './popover'
import { Search, Loader2, X, Clock, HelpCircle } from 'lucide-react'
import { cn } from '@/lib/utils'

import { SEARCH_LIMIT, highlightParts, type SearchItem as SearchResultItem } from '@/lib/global-search'
import { supabase } from '@/lib/supabase'

function HighlightText({ text, query }: { text: string; query: string }) {
  if (!query) return <span>{text}</span>
  const parts = highlightParts(text, query)
  return (
    <span>
      {parts.map((part, i) =>
        part.toLowerCase() === query.trim().toLowerCase() ? (
          <mark key={i} className="bg-primary/20 text-primary px-0.5 rounded font-semibold">{part}</mark>
        ) : (
          part
        )
      )}
    </span>
  )
}

export function GlobalSearch() {
  const [query, setQuery] = useState('')
  const [outcome, setOutcome] = useState<{
    term: string
    results: Record<string, SearchResultItem[]>
    error?: string
    partial?: boolean
  } | null>(null)
  const term = query.trim()
  const currentOutcome = outcome?.term === term ? outcome : null
  const loading = term.length >= 2 && !currentOutcome
  const results = currentOutcome?.results
  const [isOpen, setIsOpen] = useState(false)
  const [recent, setRecent] = useState<string[]>([])
  const [selectedIndex, setSelectedIndex] = useState(-1)
  
  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const router = useRouter()

  useEffect(() => {
    if (term.length < 2) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const token = (await supabase.auth.getSession()).data.session?.access_token
        if (controller.signal.aborted) return
        if (!token) throw new Error('Sign in again to search staff records.')
        const res = await fetch(`/api/search?q=${encodeURIComponent(term)}`, {
          signal: controller.signal,
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        })
        if (!res.ok) {
          throw new Error(res.status === 401 || res.status === 403
            ? 'Sign in again to search staff records.'
            : 'Search is temporarily unavailable.')
        }
        const data = await res.json()
        if (!controller.signal.aborted) setOutcome({ term, results: data.results, partial: data.partial })
      } catch (error) {
        if (!controller.signal.aborted) {
          setOutcome({ term, results: {}, error: error instanceof Error ? error.message : 'Search failed.' })
        }
      }
    }, 300)
    return () => { clearTimeout(timer); controller.abort() }
  }, [term])

  // Flattened results for keyboard navigation index calculation
  const flattenedItems = React.useMemo(() => {
    const list: SearchResultItem[] = []
    Object.values(results ?? {}).forEach(group => {
      list.push(...group)
    })
    return list
  }, [results])

  const handleSelect = (item: SearchResultItem) => {
    // Add query to recent searches
    if (query.trim()) {
      const nextRecent = [query.trim(), ...recent.filter(r => r !== query.trim())].slice(0, 5)
      setRecent(nextRecent)
    }
    setIsOpen(false)
    setQuery('')
    router.push(item.link)
  }

  // Keyboard navigation
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSelectedIndex(prev => (prev < flattenedItems.length - 1 ? prev + 1 : prev))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSelectedIndex(prev => (prev > 0 ? prev - 1 : -1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (selectedIndex >= 0 && selectedIndex < flattenedItems.length) {
        handleSelect(flattenedItems[selectedIndex])
      }
    } else if (e.key === 'Escape') {
      setIsOpen(false)
      inputRef.current?.blur()
    }
  }

  const handleRecentClick = (text: string) => {
    if (text.trim() !== term) setOutcome(null)
    setSelectedIndex(-1)
    setQuery(text)
    inputRef.current?.focus()
  }

  const clearRecent = (e: React.MouseEvent) => {
    e.stopPropagation()
    setRecent([])
  }

  const clearSearch = () => {
    setQuery('')
    setOutcome(null)
    setSelectedIndex(-1)
  }

  const hasResults = Object.keys(results ?? {}).length > 0

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <div ref={containerRef} className="relative w-full">
        <PopoverAnchor asChild>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              ref={inputRef}
              type="text"
              aria-label="Search portal records"
              maxLength={SEARCH_LIMIT}
              value={query}
              onChange={e => { if (e.target.value.trim() !== term) setOutcome(null); setQuery(e.target.value); setIsOpen(true); setSelectedIndex(-1); }}
              onFocus={() => setIsOpen(true)}
              onKeyDown={handleKeyDown}
              placeholder="Search clients, projects, documents..."
              className="pl-9 pr-14 bg-muted/75 border border-border rounded-lg text-xs focus-visible:ring-primary/30 h-9 w-full shadow-none placeholder:text-muted-foreground/80"
            />
            {loading ? (
              <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 animate-spin text-muted-foreground" />
            ) : query ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={clearSearch}
                aria-label="Clear search"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 h-6 w-6 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            ) : (
              null
            )}
          </div>
        </PopoverAnchor>

        <PopoverContent
          align="start"
          sideOffset={6}
          onOpenAutoFocus={(e) => e.preventDefault()}
          onInteractOutside={(e) => {
            if (containerRef.current?.contains(e.target as Node)) e.preventDefault()
          }}
          className="w-[var(--radix-popper-anchor-width)] min-w-[300px] bg-card border border-border shadow-2xl rounded-xl p-1.5 text-xs"
        >
          <ScrollArea className="max-h-[380px]">
            <div className="p-0.5">
              {/* Recent Searches */}
              {!query && recent.length > 0 && (
                <div className="space-y-1.5 p-1">
                  <div className="flex justify-between items-center px-2 py-1 text-[10px] text-muted-foreground uppercase font-bold tracking-wider">
                    <span>Recent Searches</span>
                    <Button type="button" variant="ghost" size="sm" onClick={clearRecent} className="h-5 px-1.5 text-[10px] hover:text-foreground font-semibold">
                      Clear All
                    </Button>
                  </div>
                  <div className="space-y-0.5">
                    {recent.map((text, idx) => (
                      <Button
                        key={idx}
                        type="button"
                        variant="ghost"
                        onClick={() => handleRecentClick(text)}
                        className="flex items-center justify-start gap-2 w-full h-8 px-2 py-1.5 rounded-lg text-xs font-normal text-muted-foreground hover:bg-muted/30 text-left"
                      >
                        <Clock className="h-3 w-3 text-muted-foreground shrink-0" />
                        <span>{text}</span>
                      </Button>
                    ))}
                  </div>
                </div>
              )}

              {!query && recent.length === 0 && (
                <div className="text-center py-6 text-muted-foreground">
                  Type at least 2 characters to search across Netgain operating files...
                </div>
              )}

              {/* Grouped Search Results */}
              {query.trim().length >= 2 && !loading && (
                <>
                  {currentOutcome?.partial && <p className="px-2 py-1 text-muted-foreground">Some sections couldn’t be searched.</p>}
                  {currentOutcome?.error ? (
                    <p role="status" className="px-2 py-4 text-muted-foreground">{currentOutcome.error}</p>
                  ) : hasResults ? (
                    <div className="space-y-3.5">
                      {Object.entries(results ?? {}).map(([category, items]) => (
                        <div key={category} className="space-y-1">
                          <Badge variant="outline" className="px-2 py-0.5 text-[9px] font-bold text-gold uppercase tracking-wider bg-gold/5 border-gold/15 ml-1">
                            {category}
                          </Badge>
                          <div className="space-y-0.5">
                            {items.map((item) => {
                              const globalIdx = flattenedItems.indexOf(item)
                              const isSelected = globalIdx === selectedIndex
                              return (
                                <Button
                                  key={item.id}
                                  type="button"
                                  variant="ghost"
                                  onClick={() => handleSelect(item)}
                                  onMouseEnter={() => setSelectedIndex(globalIdx)}
                                  className={cn(
                                    "flex flex-col items-start h-auto w-full px-2.5 py-1.5 rounded-lg text-left transition-colors font-normal",
                                    isSelected ? "bg-primary/10 text-foreground border-l-2 border-primary" : "text-muted-foreground hover:bg-muted/20 border-l-2 border-transparent"
                                  )}
                                >
                                  <span className="font-semibold text-foreground leading-snug">
                                    <HighlightText text={item.title} query={query} />
                                  </span>
                                  <span className="text-[10px] text-muted-foreground truncate w-full mt-0.5">{item.subtitle}</span>
                                </Button>
                              )
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="flex flex-col items-center justify-center py-8 text-muted-foreground">
                      <HelpCircle className="h-8 w-8 text-gold/30 mb-2" />
                      <p className="font-semibold">No matches found</p>
                      <p className="text-[10px] text-muted-foreground/80 mt-1">Refine your query or check spelling</p>
                    </div>
                  )}
                </>
              )}

              {loading && (
                <div className="flex items-center justify-center py-10 text-muted-foreground gap-2">
                  <Loader2 className="h-4 w-4 animate-spin text-gold" />
                  <span>Searching operations records...</span>
                </div>
              )}
            </div>
          </ScrollArea>
        </PopoverContent>
      </div>
    </Popover>
  )
}
