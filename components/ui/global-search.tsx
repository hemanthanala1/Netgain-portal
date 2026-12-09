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

interface SearchResultItem {
  id: string
  title: string
  subtitle: string
  link: string
}

function HighlightText({ text, query }: { text: string; query: string }) {
  if (!query) return <span>{text}</span>
  const parts = text.split(new RegExp(`(${query})`, 'gi'))
  return (
    <span>
      {parts.map((part, i) =>
        part.toLowerCase() === query.toLowerCase() ? (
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
  const [loading, setLoading] = useState(false)
  const [results, setResults] = useState<Record<string, SearchResultItem[]>>({})
  const [isOpen, setIsOpen] = useState(false)
  const [recent, setRecent] = useState<string[]>([])
  const [selectedIndex, setSelectedIndex] = useState(-1)
  
  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const router = useRouter()

  // Load recent searches
  useEffect(() => {
    const saved = localStorage.getItem('nbos_recent_searches')
    if (saved) {
      let active = true
      queueMicrotask(() => {
        if (!active) return
        try {
          setRecent(JSON.parse(saved))
        } catch (e) {
          console.error(e)
        }
      })
      return () => {
        active = false
      }
    }
  }, [])

  // Backdrop click listener to close popover
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  // Execute instant API search
  useEffect(() => {
    if (query.trim().length < 2) {
      let active = true
      queueMicrotask(() => {
        if (!active) return
        setResults({})
        setLoading(false)
      })
      return () => {
        active = false
      }
    }

    const delayDebounceFn = setTimeout(async () => {
      setLoading(true)
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`)
        const data = await res.json()
        if (data.success && data.results) {
          setResults(data.results)
        } else {
          setResults({})
        }
      } catch (err) {
        console.error(err)
        setResults({})
      } finally {
        setLoading(false)
      }
    }, 300)

    return () => clearTimeout(delayDebounceFn)
  }, [query])

  // Flattened results for keyboard navigation index calculation
  const flattenedItems = React.useMemo(() => {
    const list: SearchResultItem[] = []
    Object.values(results).forEach(group => {
      list.push(...group)
    })
    return list
  }, [results])

  const handleSelect = (item: SearchResultItem) => {
    // Add query to recent searches
    if (query.trim()) {
      const nextRecent = [query.trim(), ...recent.filter(r => r !== query.trim())].slice(0, 5)
      setRecent(nextRecent)
      localStorage.setItem('nbos_recent_searches', JSON.stringify(nextRecent))
    }
    setIsOpen(false)
    setQuery('')
    if (item.link.startsWith('http')) {
      window.open(item.link, '_blank')
    } else {
      router.push(item.link)
    }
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
    setQuery(text)
    inputRef.current?.focus()
  }

  const clearRecent = (e: React.MouseEvent) => {
    e.stopPropagation()
    setRecent([])
    localStorage.removeItem('nbos_recent_searches')
  }

  const clearSearch = () => {
    setQuery('')
    setResults({})
    setSelectedIndex(-1)
  }

  const hasResults = Object.keys(results).length > 0

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <div ref={containerRef} className="relative w-full">
        <PopoverAnchor asChild>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              ref={inputRef}
              type="text"
              value={query}
              onChange={e => { setQuery(e.target.value); setIsOpen(true); setSelectedIndex(-1); }}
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
              <kbd className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 hidden sm:inline-flex h-5 select-none items-center gap-0.5 rounded border border-border bg-card px-1.5 font-mono text-[10px] font-medium text-muted-foreground">
                ⌘K
              </kbd>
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
                  {hasResults ? (
                    <div className="space-y-3.5">
                      {Object.entries(results).map(([category, items]) => (
                        <div key={category} className="space-y-1">
                          <Badge variant="outline" className="px-2 py-0.5 text-[9px] font-bold text-gold uppercase tracking-wider bg-gold/5 border-gold/15 ml-1">
                            {category}
                          </Badge>
                          <div className="space-y-0.5">
                            {items.map((item) => {
                              const globalIdx = flattenedItems.findIndex(x => x.id === item.id)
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
