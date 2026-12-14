import React, { useState, useMemo, useCallback } from 'react'
import { cn } from '@/lib/utils'
import { Button } from './button'
import { Input } from './input'
import { Badge } from './badge'
import { Checkbox } from './checkbox'
import { Label } from './label'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from './table'
import { Popover, PopoverTrigger, PopoverContent } from './popover'
import { ChevronLeft, ChevronRight, ListFilter, ArrowUpDown } from 'lucide-react'
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger, DropdownMenuLabel, DropdownMenuSeparator } from './dropdown-menu'
import { Search, Download, SlidersHorizontal, ChevronDown, ChevronUp, ChevronsUpDown, EyeOff, X, Calendar, Bookmark, Pin, Trash2, Clock } from 'lucide-react'
import { EmptyState } from './empty-state'

export interface ColumnDef<T = any> {
  header: string
  accessor: keyof T | string
  cell?: (row: T) => React.ReactNode
  sortable?: boolean
  sticky?: boolean
  className?: string
}

interface FilterOption {
  label: string
  value: string
}

interface FilterDef {
  key: string
  label: string
  options: FilterOption[]
}

export interface BulkAction {
  label: string
  icon?: React.ComponentType<{ className?: string }>
  variant?: 'default' | 'destructive' | 'outline' | 'ghost'
  action: string
}

const DATE_PRESETS = [
  { label: 'Today', value: 'today' },
  { label: 'Yesterday', value: 'yesterday' },
  { label: 'This Week', value: 'this_week' },
  { label: 'This Month', value: 'this_month' },
  { label: 'This Quarter', value: 'this_quarter' },
  { label: 'This Year', value: 'this_year' },
]

interface DataTableProps<T = any> {
  compact?: (row: T) => {
    title: string
    subtitle?: string
    value?: React.ReactNode
    status?: string
  }
  tabletColumns?: string[]
  data: T[]
  columns: ColumnDef<T>[]
  searchPlaceholder?: string
  searchKeys?: (keyof T | string)[]
  exportFileName?: string
  actions?: React.ReactNode
  onRowClick?: (row: T) => void
  initialSort?: { key: string; direction: 'asc' | 'desc' }
  filterDefs?: FilterDef[]
  filters?: Record<string, string>
  onFiltersChange?: (filters: Record<string, string>) => void
  emptyTitle?: string
  emptyDescription?: string
  emptyIcon?: any
  emptyAction?: {
    label: string
    onClick: () => void
    icon?: any
  }
  // Bulk selection
  enableBulkSelect?: boolean
  bulkActions?: BulkAction[]
  onBulkAction?: (action: string, selectedRows: T[]) => void
  rowKey?: (row: T) => string
  // Date filter
  dateKey?: string
  // Saved filters key
  savedFiltersKey?: string
  initialSearch?: string
}

export function DataTable<T = any>({
  data,
  compact,
  tabletColumns,
  columns,
  searchPlaceholder = "Search...",
  searchKeys,
  exportFileName = "export",
  actions,
  onRowClick,
  initialSort,
  filterDefs = [],
  filters,
  onFiltersChange,
  emptyTitle,
  emptyDescription,
  emptyIcon,
  emptyAction,
  enableBulkSelect = false,
  bulkActions = [],
  onBulkAction,
  rowKey,
  dateKey,
  savedFiltersKey,
  initialSearch = '',
}: DataTableProps<T>) {
  // States
  const [searchQuery, setSearchQuery] = useState(initialSearch)
  const previousSearch = React.useRef(initialSearch)
  const [sortConfig, setSortConfig] = useState<{ key: string; direction: 'asc' | 'desc' } | null>(initialSort || null)
  const [page, setCurrentPage] = useState(1)
  const [pageSize, setPageSize] = useState(12)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [visibleColumns, setVisibleColumns] = useState<string[]>(() =>
    columns.map(c => String(c.accessor))
  )
  const [localFilters, setLocalFilters] = useState<Record<string, string>>({})
  const activeFilters = filters ?? localFilters
  const setActiveFilters = onFiltersChange ?? setLocalFilters
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set())
  const [datePreset, setDatePreset] = useState<string>('all')

  // Saved/Pinned/Recent Filters state
  interface SavedFilter {
    name: string
    searchQuery: string
    activeFilters: Record<string, string>
    datePreset: string
    isPinned?: boolean
  }

  const [savedFilters, setSavedFilters] = useState<SavedFilter[]>([])
  const [pinnedFilter, setPinnedFilter] = useState<SavedFilter | null>(null)
  const [recentFilters, setRecentFilters] = useState<Omit<SavedFilter, 'name'>[]>([])
  const [newFilterName, setNewFilterName] = useState('')

  // Load from LocalStorage on mount/key change
  React.useEffect(() => {
    if (!savedFiltersKey) return
    let active = true
    queueMicrotask(() => {
      if (!active) return
      try {
        const saved = localStorage.getItem(`nbos_sf_${savedFiltersKey}`)
        if (saved) {
          const parsed = JSON.parse(saved) as SavedFilter[]
          setSavedFilters(parsed)
          const pinned = parsed.find(f => f.isPinned)
          if (pinned) {
            setPinnedFilter(pinned)
            if (!previousSearch.current) setSearchQuery(pinned.searchQuery)
            setActiveFilters(pinned.activeFilters)
            setDatePreset(pinned.datePreset)
          }
        }

        const recents = localStorage.getItem(`nbos_rf_${savedFiltersKey}`)
        if (recents) {
          setRecentFilters(JSON.parse(recents))
        }
      } catch (e) {
        console.error(e)
      }
    })
    return () => {
      active = false
    }
  }, [savedFiltersKey, setActiveFilters])

  // Save to LocalStorage helper
  const persistSavedFilters = (filters: SavedFilter[]) => {
    if (!savedFiltersKey) return
    localStorage.setItem(`nbos_sf_${savedFiltersKey}`, JSON.stringify(filters))
    setSavedFilters(filters)
    setPinnedFilter(filters.find(f => f.isPinned) || null)
  }

  // Save current as named filter
  const handleSaveCurrentFilter = (name: string) => {
    if (!name.trim()) return
    const newFilter: SavedFilter = {
      name: name.trim(),
      searchQuery,
      activeFilters,
      datePreset
    }
    const updated = [...savedFilters.filter(f => f.name !== name.trim()), newFilter]
    persistSavedFilters(updated)
    setNewFilterName('')
  }

  // Pin a filter
  const handlePinFilter = (name: string) => {
    const updated = savedFilters.map(f => ({
      ...f,
      isPinned: f.name === name ? !f.isPinned : false
    }))
    persistSavedFilters(updated)
  }

  // Delete a saved filter
  const handleDeleteFilter = (name: string) => {
    const updated = savedFilters.filter(f => f.name !== name)
    persistSavedFilters(updated)
  }

  // Apply a saved filter
  const applySavedFilter = (filter: Omit<SavedFilter, 'name'>) => {
    setSearchQuery(filter.searchQuery)
    setActiveFilters(filter.activeFilters)
    setDatePreset(filter.datePreset)
    setCurrentPage(1)
    setSelectedKeys(new Set())
  }

  // Track recent filter changes (debounce or on filter change)
  React.useEffect(() => {
    if (!savedFiltersKey) return
    // Only track if something is actually filtered
    const hasActiveFilters = Object.values(activeFilters).some(v => v && v !== 'all')
    if (!searchQuery && !hasActiveFilters && datePreset === 'all') return

    const timer = setTimeout(() => {
      const current = { searchQuery, activeFilters, datePreset }
      setRecentFilters(prev => {
        // Remove duplicate
        const filtered = prev.filter(p => 
          JSON.stringify(p.activeFilters) !== JSON.stringify(activeFilters) ||
          p.searchQuery !== searchQuery ||
          p.datePreset !== datePreset
        )
        const updated = [current, ...filtered].slice(0, 3)
        localStorage.setItem(`nbos_rf_${savedFiltersKey}`, JSON.stringify(updated))
        return updated
      })
    }, 1000)

    return () => clearTimeout(timer)
  }, [searchQuery, activeFilters, datePreset, savedFiltersKey])

  React.useEffect(() => {
    if (previousSearch.current === initialSearch) return
    previousSearch.current = initialSearch
    let active = true
    queueMicrotask(() => {
      if (active) {
        setSearchQuery(initialSearch)
        setCurrentPage(1)
        setSelectedKeys(new Set())
      }
    })
    return () => {
      active = false
    }
  }, [initialSearch])

  const getKey = useCallback((row: T): string => {
    if (rowKey) return rowKey(row)
    return String((row as any).id ?? (row as any).key ?? data.indexOf(row))
  }, [rowKey, data])

  // Reset page when search or filters change
  const handleSearchChange = (val: string) => {
    setSearchQuery(val)
    setCurrentPage(1)
    setSelectedKeys(new Set())
  }

  const handleFilterChange = (key: string, val: string) => {
    setActiveFilters({ ...activeFilters, [key]: val })
    setCurrentPage(1)
    setSelectedKeys(new Set())
  }

  const clearFilters = () => {
    setSearchQuery('')
    setActiveFilters({})
    setDatePreset('all')
    setCurrentPage(1)
    setSelectedKeys(new Set())
  }

  const handleSort = (key: string, sortable?: boolean) => {
    if (!sortable) return
    let direction: 'asc' | 'desc' = 'asc'
    if (sortConfig && sortConfig.key === key && sortConfig.direction === 'asc') {
      direction = 'desc'
    }
    setSortConfig({ key, direction })
  }

  // Date preset filter
  const matchesDatePreset = useCallback((row: T): boolean => {
    if (!dateKey || datePreset === 'all') return true
    const val = (row as any)[dateKey]
    if (!val) return true
    const d = new Date(val)
    const today = new Date()
    today.setHours(0, 0, 0, 0)

    if (datePreset === 'today') {
      return d >= today
    } else if (datePreset === 'yesterday') {
      const yesterday = new Date(today)
      yesterday.setDate(today.getDate() - 1)
      return d >= yesterday && d < today
    } else if (datePreset === 'this_week') {
      const weekStart = new Date(today)
      weekStart.setDate(today.getDate() - today.getDay())
      return d >= weekStart
    } else if (datePreset === 'this_month') {
      return d.getMonth() === today.getMonth() && d.getFullYear() === today.getFullYear()
    } else if (datePreset === 'this_quarter') {
      const quarter = Math.floor(today.getMonth() / 3)
      const qStart = new Date(today.getFullYear(), quarter * 3, 1)
      return d >= qStart
    } else if (datePreset === 'this_year') {
      return d.getFullYear() === today.getFullYear()
    }
    return true
  }, [dateKey, datePreset])

  // Filtered data
  const filteredData = useMemo(() => {
    return data.filter(row => {
      if (searchQuery.trim() && searchKeys && searchKeys.length > 0) {
        const query = searchQuery.toLowerCase().trim()
        const matchesSearch = searchKeys.some(key => {
          const val = row[key as keyof T]
          return val ? String(val).toLowerCase().includes(query) : false
        })
        if (!matchesSearch) return false
      }

      for (const [filterKey, filterValue] of Object.entries(activeFilters)) {
        if (filterValue && filterValue !== 'all') {
          const rowValue = row[filterKey as keyof T]
          if (rowValue === undefined || String(rowValue).toLowerCase() !== filterValue.toLowerCase()) {
            return false
          }
        }
      }

      if (!matchesDatePreset(row)) return false

      return true
    })
  }, [data, searchQuery, searchKeys, activeFilters, matchesDatePreset])

  // Sorted data
  const sortedData = useMemo(() => {
    const sorted = [...filteredData]
    if (sortConfig) {
      const { key, direction } = sortConfig
      sorted.sort((a: any, b: any) => {
        const valA = a[key]
        const valB = b[key]
        if (valA === undefined || valA === null) return direction === 'asc' ? 1 : -1
        if (valB === undefined || valB === null) return direction === 'asc' ? -1 : 1
        if (typeof valA === 'number' && typeof valB === 'number') {
          return direction === 'asc' ? valA - valB : valB - valA
        }
        const strA = String(valA).toLowerCase()
        const strB = String(valB).toLowerCase()
        return direction === 'asc' ? strA.localeCompare(strB) : strB.localeCompare(strA)
      })
    }
    return sorted
  }, [filteredData, sortConfig])

  const totalPages = Math.max(1, Math.ceil(sortedData.length / pageSize))
  const currentPage = Math.min(page, totalPages)
  const pageStart = (currentPage - 1) * pageSize
  const pageWindow = Math.max(1, Math.min(currentPage - 1, totalPages - 2))

  // Paginated data
  const paginatedData = useMemo(() => {
    const start = (currentPage - 1) * pageSize
    return sortedData.slice(start, start + pageSize)
  }, [sortedData, currentPage, pageSize])



  // Bulk selection helpers
  const pageKeys = useMemo(() => paginatedData.map(getKey), [paginatedData, getKey])
  const allPageSelected = pageKeys.length > 0 && pageKeys.every(k => selectedKeys.has(k))
  const somePageSelected = pageKeys.some(k => selectedKeys.has(k))
  const selectedRows = useMemo(() =>
    sortedData.filter(r => selectedKeys.has(getKey(r))),
    [sortedData, selectedKeys, getKey]
  )

  const toggleSelectAll = () => {
    if (allPageSelected) {
      setSelectedKeys(prev => {
        const next = new Set(prev)
        pageKeys.forEach(k => next.delete(k))
        return next
      })
    } else {
      setSelectedKeys(prev => {
        const next = new Set(prev)
        pageKeys.forEach(k => next.add(k))
        return next
      })
    }
  }

  const toggleRow = (key: string) => {
    setSelectedKeys(prev => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  // Active filter chips
  const activeFilterChips = (() => {
    const chips: { label: string; onRemove: () => void }[] = []

    if (datePreset !== 'all') {
      const preset = DATE_PRESETS.find(p => p.value === datePreset)
      if (preset) chips.push({ label: preset.label, onRemove: () => setPeriod('all') })
    }
    for (const [key, val] of Object.entries(activeFilters)) {
      if (val && val !== 'all') {
        const def = filterDefs.find(f => f.key === key)
        const opt = def?.options.find(o => o.value === val)
        if (def) {
          chips.push({
            label: `${def.label}: ${opt?.label ?? val}`,
            onRemove: () => handleFilterChange(key, 'all')
          })
        }
      }
    }
    return chips
  })()

  // Export CSV
  const handleExportCSV = () => {
    const headers = columns
      .filter(c => visibleColumns.includes(String(c.accessor)))
      .map(c => c.header)
      .join(',')

    const exportRows = selectedKeys.size > 0 ? selectedRows : sortedData
    const rows = exportRows.map(row =>
      columns
        .filter(c => visibleColumns.includes(String(c.accessor)))
        .map(c => {
          const val = row[c.accessor as keyof T]
          const str = val != null ? String(val).replace(/"/g, '""') : ''
          return `"${str}"`
        })
        .join(',')
    )

    const csvContent = [headers, ...rows].join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.setAttribute("href", url)
    link.setAttribute("download", `${exportFileName}_${new Date().toISOString().slice(0, 10)}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  const primaryFilter = filterDefs.find(def => /status/i.test(def.key)) || filterDefs[0]
  const shown = columns.filter(col => visibleColumns.includes(String(col.accessor)))
  const secondary = shown.filter(col => tabletColumns && !tabletColumns.includes(String(col.accessor)))
  const hasDetails = paginatedData.length > 0 && secondary.length > 0 && secondary.length < shown.length
  const cell = (row: T, col: ColumnDef<T>) =>
    col.cell ? col.cell(row) : String(row[col.accessor as keyof T] ?? '-')
  const counts = new Map<string, number>()
  if (primaryFilter) {
    for (const row of data) {
      const key = String(row[primaryFilter.key as keyof T]).toLowerCase()
      counts.set(key, (counts.get(key) || 0) + 1)
    }
  }
  function setPeriod(period: string) {
    setDatePreset(period)
    setCurrentPage(1)
    setSelectedKeys(new Set())
  }

  return (
    <div className="space-y-3">
      {/* Bulk Actions Bar */}
      {enableBulkSelect && selectedKeys.size > 0 && (
        <div className="flex flex-wrap items-center gap-3 px-4 py-2.5 bg-card border border-border rounded-xl animate-in slide-in-from-top-2 duration-200">
          <span className="text-xs font-semibold text-gold">
            {selectedKeys.size} {selectedKeys.size === 1 ? 'record' : 'records'} selected
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {bulkActions.map(ba => {
              const Icon = ba.icon
              return (
                <Button
                  key={ba.action}
                  variant={ba.variant || 'outline'}
                  size="sm"
                  className="h-7 text-xs gap-1.5"
                  onClick={() => onBulkAction?.(ba.action, selectedRows)}
                  aria-label={ba.label}
                >
                  {Icon && <Icon className="h-3 w-3" />}
                  {ba.label}
                </Button>
              )
            })}
            <Button
              variant="ghost"
              size="sm"
              className="h-7 text-xs text-muted-foreground hover:text-foreground ml-2"
              onClick={() => setSelectedKeys(new Set())}
              aria-label="Clear selection"
            >
              <X className="h-3 w-3 mr-1" />
              Clear
            </Button>
          </div>
        </div>
      )}

      {primaryFilter && primaryFilter.options.length > 0 && (
        <div className="segments" role="group" aria-label={primaryFilter.label}>
          {[{ value: 'all', label: 'All' }, ...primaryFilter.options.filter(o => o.value !== 'all')].map(option => {
            const active = (activeFilters[primaryFilter.key] || 'all') === option.value
            return (
              <button key={option.value} type="button" className="segment" aria-pressed={active}
                onClick={() => handleFilterChange(primaryFilter.key, option.value)}>
                {option.label}
                <span className={cn('segment-count', !active && 'hidden sm:inline')}>
                  {option.value === 'all' ? data.length : counts.get(option.value.toLowerCase()) || 0}
                </span>
              </button>
            )
          })}
        </div>
      )}

      <div className="flex items-center gap-2">
        {searchKeys && searchKeys.length > 0 && (
          <div className="relative flex-1 min-w-0">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              className="pl-9 bg-card border-border rounded-full text-[13px] h-10"
              placeholder={searchPlaceholder}
              value={searchQuery}
              onChange={e => handleSearchChange(e.target.value)}
              aria-label={searchPlaceholder}
            />
          </div>
        )}

        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline" aria-label="Filters and table options" className="relative size-10 p-0 sm:w-auto sm:px-4 border-border">
              <ListFilter /><span className="hidden sm:inline">Filters</span>
              {activeFilterChips.length > 0 && (
                <span className="absolute -top-1 -right-1 min-w-4 rounded-full bg-[hsl(var(--highlight))] px-1 text-[10px] text-black sm:static">
                  {activeFilterChips.length}
                </span>
              )}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="max-h-[70dvh] w-64 overflow-y-auto rounded-2xl p-3">
            <div className="flex flex-col gap-2">
              <p className="text-xs font-semibold">Filters and table options</p>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm"><ArrowUpDown />Sort by</Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {columns.filter(c => c.sortable).map(col => (
                    <DropdownMenuCheckboxItem key={String(col.accessor)} checked={sortConfig?.key === col.accessor}
                      onCheckedChange={() => handleSort(String(col.accessor), true)}>
                      {col.header} {sortConfig?.key === col.accessor && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                    </DropdownMenuCheckboxItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
              {savedFiltersKey && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="outline"
                      size="sm"
                      className={cn(
                        "h-9 border-border bg-card text-xs gap-1.5 font-normal",
                        (pinnedFilter || searchQuery || Object.values(activeFilters).some(v => v && v !== 'all') || datePreset !== 'all') && "border-gold/50 text-gold-dark dark:text-gold"
                      )}
                      aria-label="Saved filters"
                    >
                      <Bookmark className="h-3.5 w-3.5 text-gold" />
                      {pinnedFilter ? `Filter: ${pinnedFilter.name}` : 'Saved Filters'}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-56 border-border bg-popover text-popover-foreground">
                    <DropdownMenuLabel className="text-xs font-semibold text-foreground">Saved Filters</DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    {savedFilters.length === 0 ? (
                      <div className="py-2 px-2.5 text-xs text-muted-foreground italic text-center">No saved filters yet</div>
                    ) : (
                      savedFilters.map(f => (
                        <div key={f.name} className="flex items-center justify-between px-1.5 py-0.5 hover:bg-gold/5 rounded transition-colors" onClick={e => e.stopPropagation()}>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => applySavedFilter(f)}
                            className="h-7 px-1.5 text-xs text-left justify-start truncate flex-1 font-normal hover:text-gold hover:bg-transparent"
                          >
                            {f.name}
                          </Button>
                          <div className="flex items-center gap-0.5">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={() => handlePinFilter(f.name)}
                              title={f.isPinned ? "Unpin filter" : "Pin as default"}
                              className={cn("h-6 w-6 text-muted-foreground hover:text-gold", f.isPinned && "text-gold")}
                            >
                              <Pin className="h-3 w-3" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={() => handleDeleteFilter(f.name)}
                              title="Delete saved filter"
                              className="h-6 w-6 text-muted-foreground hover:text-destructive"
                            >
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          </div>
                        </div>
                      ))
                    )}

                    {recentFilters.length > 0 && (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuLabel className="text-xs font-semibold text-muted-foreground flex items-center gap-1"><Clock className="h-3 w-3" /> Recents</DropdownMenuLabel>
                        {recentFilters.map((rf, idx) => (
                          <div key={idx} className="px-1 py-0.5" onClick={e => e.stopPropagation()}>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => applySavedFilter(rf)}
                              className="h-7 px-1.5 text-xs text-left justify-start truncate w-full font-normal text-muted-foreground hover:text-gold"
                            >
                              Search: "{rf.searchQuery || 'None'}", Date: {rf.datePreset}
                            </Button>
                          </div>
                        ))}
                      </>
                    )}

                    <DropdownMenuSeparator />
                    <div className="p-2 flex flex-col gap-1.5" onClick={e => e.stopPropagation()}>
                      <Label className="text-[10px] text-muted-foreground">Save Current Setup</Label>
                      <div className="flex gap-1">
                        <Input
                          placeholder="Filter name..."
                          value={newFilterName}
                          onChange={e => setNewFilterName(e.target.value)}
                          className="h-7 text-xs bg-background border-input text-foreground flex-1"
                        />
                        <Button
                          size="sm"
                          variant="gold"
                          className="h-7 px-2 text-[10px]"
                          onClick={() => handleSaveCurrentFilter(newFilterName)}
                          disabled={!newFilterName.trim()}
                        >
                          Save
                        </Button>
                      </div>
                    </div>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}

              {/* Dropdown filters */}
              {filterDefs.map(def => (
                <DropdownMenu key={def.key}>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="outline"
                      size="sm"
                      className={cn(
                        "h-9 border-border bg-card text-xs gap-1.5 font-normal",
                        activeFilters[def.key] && activeFilters[def.key] !== 'all' && "border-gold/50 text-gold-dark dark:text-gold"
                      )}
                    >
                      <SlidersHorizontal className="h-3 w-3 text-muted-foreground" />
                      {def.label}: {def.options.find(o => o.value === (activeFilters[def.key] || 'all'))?.label || 'All'}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="border-border">
                    <DropdownMenuLabel className="text-xs font-semibold text-foreground">{def.label}</DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuCheckboxItem
                      checked={!activeFilters[def.key] || activeFilters[def.key] === 'all'}
                      onCheckedChange={() => handleFilterChange(def.key, 'all')}
                      className="text-xs"
                    >
                      All
                    </DropdownMenuCheckboxItem>
                    {def.options.map(opt => (
                      <DropdownMenuCheckboxItem
                        key={opt.value}
                        checked={activeFilters[def.key] === opt.value}
                        onCheckedChange={() => handleFilterChange(def.key, opt.value)}
                        className="text-xs"
                      >
                        {opt.label}
                      </DropdownMenuCheckboxItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              ))}

              {/* Date preset filter */}
              {dateKey && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="outline"
                      size="sm"
                      className={cn(
                        "h-9 border-border bg-card text-xs gap-1.5 font-normal",
                        datePreset !== 'all' && "border-gold/50 text-gold-dark dark:text-gold"
                      )}
                    >
                      <Calendar className="h-3 w-3 text-muted-foreground" />
                      {datePreset === 'all' ? 'All Time' : DATE_PRESETS.find(p => p.value === datePreset)?.label}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="border-border">
                    <DropdownMenuLabel className="text-xs font-semibold text-foreground">Date Range</DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuCheckboxItem checked={datePreset === 'all'} onCheckedChange={() => setPeriod('all')} className="text-xs">
                      All Time
                    </DropdownMenuCheckboxItem>
                    {DATE_PRESETS.map(p => (
                      <DropdownMenuCheckboxItem
                        key={p.value}
                        checked={datePreset === p.value}
                        onCheckedChange={() => setPeriod(p.value)}
                        className="text-xs"
                      >
                        {p.label}
                      </DropdownMenuCheckboxItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm" className="h-9 border-border bg-card text-xs gap-1.5" aria-label="Toggle columns">
                    <EyeOff className="h-3.5 w-3.5 text-muted-foreground" />
                    Columns
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48 border-border">
                  <DropdownMenuLabel className="text-xs font-semibold text-foreground">Toggle Columns</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {columns.map(c => (
                    <DropdownMenuCheckboxItem
                      key={String(c.accessor)}
                      checked={visibleColumns.includes(String(c.accessor))}
                      onCheckedChange={(checked) => {
                        if (checked) {
                          setVisibleColumns([...visibleColumns, String(c.accessor)])
                        } else {
                          if (visibleColumns.length > 1) {
                            setVisibleColumns(visibleColumns.filter(vc => vc !== String(c.accessor)))
                          }
                        }
                      }}
                      className="text-xs"
                    >
                      {c.header}
                    </DropdownMenuCheckboxItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>

              <Button
                variant="outline"
                size="sm"
                className="h-9 border-border bg-card text-xs gap-1.5 sm:hidden"
                onClick={handleExportCSV}
                aria-label={selectedKeys.size > 0 ? `Export ${selectedKeys.size} selected records` : 'Export all as CSV'}
              >
                <Download className="h-3.5 w-3.5 text-gold" />
                {selectedKeys.size > 0 ? `Export (${selectedKeys.size})` : 'Export CSV'}
              </Button>

            </div>
          </PopoverContent>
        </Popover>
        <Button className="hidden h-10 border-border sm:inline-flex" variant="outline" onClick={handleExportCSV}>
          <Download /> Export{selectedKeys.size > 0 && ' (' + selectedKeys.size + ')'}
        </Button>
        {actions}
      </div>

      {/* Active filter chips */}
      {(activeFilterChips.length > 0 || searchQuery) && (
        <div className="flex flex-wrap items-center gap-2">
          {activeFilterChips.map((chip, i) => (
            <Badge
              key={i}
              variant="outline"
              className="gap-1 text-xs bg-card max-w-full rounded-full pl-3 pr-1 font-medium"
            >
              <span className="truncate">{chip.label}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={chip.onRemove}
                className="size-6 p-0 ml-0.5 hover:bg-transparent hover:text-foreground transition-colors"
                aria-label={`Remove filter: ${chip.label}`}
              >
                <X className="h-2.5 w-2.5" />
              </Button>
            </Badge>
          ))}
          <button type="button" className="text-xs font-medium text-orchid" onClick={clearFilters}>Clear all</button>
          <span className="ml-auto text-xs text-muted-foreground" aria-live="polite">
            {filteredData.length} of {data.length} records
          </span>
        </div>
      )}

      {/* Main Table */}
      <div className="overflow-hidden rounded-2xl border bg-card">
        {compact && paginatedData.length > 0 && (
          <div className="divide-y md:hidden">
            {enableBulkSelect && (
              <label className="flex items-center gap-2 bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                <Checkbox checked={allPageSelected ? true : somePageSelected ? 'indeterminate' : false}
                  onCheckedChange={toggleSelectAll} />Select page
              </label>
            )}
            {paginatedData.map(row => {
              const key = getKey(row)
              const { title, subtitle, value, status } = compact(row)
              const open = expanded === key
              return (
                <div key={key} className={cn('px-3', selectedKeys.has(key) && 'bg-muted')}>
                  <div className="flex items-center gap-2">
                    {enableBulkSelect && <Checkbox aria-label={`Select ${title}`} checked={selectedKeys.has(key)} onCheckedChange={() => toggleRow(key)} />}
                    <button type="button" aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-2 py-3 text-left"
                      onClick={() => setExpanded(open ? null : key)}>
                      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent text-xs font-semibold uppercase">
                        {title?.slice(0, 1)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-semibold">{title}</span>
                        <span className="block truncate text-[11px] text-muted-foreground">{subtitle}</span>
                      </span>
                      <span className="flex max-w-[42%] flex-col items-end gap-1 text-xs font-semibold tabular-nums [overflow-wrap:anywhere]">
                        {value}
                        {status && <StatusPill status={status} />}
                      </span>
                    </button>
                  </div>
                  {open && (
                    <div className="pb-3">
                      <RowDetails columns={shown} row={row} render={cell} />
                      {onRowClick && <Button variant="outline" className="mt-2 w-full" onClick={() => onRowClick(row)}>Open record</Button>}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
        <div className={compact && paginatedData.length ? 'hidden md:block' : undefined}>
          <Table className="record-table">
            <TableHeader className={compact && !paginatedData.length ? "hidden md:table-header-group" : undefined}>
              <TableRow className="border-b border-border bg-muted/40 hover:bg-muted/40">
                {hasDetails && <TableHead className="w-8 xl:hidden"><span className="sr-only">Details</span></TableHead>}
                {/* Bulk select header checkbox */}
                {enableBulkSelect && (
                  <TableHead className="py-3 px-3 w-10 h-auto">
                    <Checkbox
                      checked={allPageSelected ? true : somePageSelected ? 'indeterminate' : false}
                      onCheckedChange={() => toggleSelectAll()}
                      aria-label={allPageSelected ? 'Deselect all on page' : 'Select all on page'}
                    />
                  </TableHead>
                )}

                {columns
                  .filter(c => visibleColumns.includes(String(c.accessor)))
                  .map((col, idx) => {
                    const isSorted = sortConfig?.key === String(col.accessor)
                    const isSortAsc = sortConfig?.direction === 'asc'
                    return (
                      <TableHead
                        key={idx}
                        onClick={() => handleSort(String(col.accessor), col.sortable)}
                        className={cn(
                          "py-3 px-3 h-auto text-left text-[10px] font-semibold text-muted-foreground uppercase tracking-wider select-none",
                          hasDetails && secondary.includes(col) && 'hidden xl:table-cell',
                          col.sortable && "cursor-pointer hover:text-foreground",
                          col.sticky && "sticky left-0 bg-card z-10",
                          col.className
                        )}
                        scope="col"
                        aria-sort={isSorted ? (isSortAsc ? 'ascending' : 'descending') : undefined}
                        tabIndex={col.sortable ? 0 : undefined}
                        onKeyDown={event => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault()
                            handleSort(String(col.accessor), col.sortable)
                          }
                        }}
                      >
                        <div className="flex items-center gap-1">
                          {col.header}
                          {col.sortable && (
                            <span className="text-muted-foreground/60">
                              {isSorted ? (
                                isSortAsc ? <ChevronUp className="h-3.5 w-3.5 text-gold" /> : <ChevronDown className="h-3.5 w-3.5 text-gold" />
                              ) : (
                                <ChevronsUpDown className="h-3.5 w-3.5" />
                              )}
                            </span>
                          )}
                        </div>
                      </TableHead>
                    )
                  })}
              </TableRow>
            </TableHeader>
            <TableBody className="divide-y divide-border/40">
              {paginatedData.length === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={shown.length + (enableBulkSelect ? 1 : 0)} className="p-2 sm:p-8">
                    <EmptyState
                      icon={emptyIcon || Search}
                      title={emptyTitle || "No results found"}
                      description={emptyDescription || "Try adjusting your search query or filters."}
                      action={emptyAction}
                    />
                  </TableCell>
                </TableRow>
              ) : (
                paginatedData.map(row => {
                  const key = getKey(row)
                  const isSelected = selectedKeys.has(key)
                  return (
                    <React.Fragment key={key}>
                      <TableRow
                        data-state={isSelected ? 'selected' : undefined}
                        className={cn(
                          "border-b border-border/20 hover:bg-muted/15 transition-colors",
                          onRowClick && "cursor-pointer",
                          isSelected && "bg-gold/5 border-gold/20"
                        )}
                      >
                        {hasDetails && (
                          <TableCell className="xl:hidden">
                            <Button variant="ghost" size="icon" className="size-7" aria-label="Row details" aria-expanded={expanded === key} onClick={() => setExpanded(expanded === key ? null : key)}>
                              <ChevronDown className={cn(expanded === key && 'rotate-180')} />
                            </Button>
                          </TableCell>
                        )}
                        {enableBulkSelect && (
                          <TableCell className="py-2 px-3" onClick={e => e.stopPropagation()}>
                            <Checkbox
                              checked={isSelected}
                              onCheckedChange={() => toggleRow(key)}
                              aria-label={isSelected ? 'Deselect row' : 'Select row'}
                            />
                          </TableCell>
                        )}
                        {columns
                          .filter(c => visibleColumns.includes(String(c.accessor)))
                          .map(col => {
                            const val = row[col.accessor as keyof T]
                            return (
                              <TableCell
                                key={String(col.accessor)}
                                onClick={() => onRowClick?.(row)}
                                className={cn(
                                  "py-2 px-3 text-[13px] font-normal text-foreground",
                                  hasDetails && secondary.includes(col) && 'hidden xl:table-cell',
                                  col.sticky && "sticky left-0 bg-card group-hover:bg-muted/40 z-10",
                                  col.className
                                )}
                              >
                                {col.cell ? col.cell(row) : (val !== undefined && val !== null ? String(val) : '—')}
                              </TableCell>
                            )
                          })}
                      </TableRow>
                      {hasDetails && expanded === key && (
                        <TableRow className="xl:hidden">
                          <TableCell colSpan={shown.length + 2} className="px-5 py-3">
                            <RowDetails columns={secondary} row={row} render={cell} />
                          </TableCell>
                        </TableRow>
                      )}
                    </React.Fragment>
                  )
                })
              )}
            </TableBody>
          </Table>

        </div>
        {sortedData.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t px-3 py-2.5 text-xs text-muted-foreground sm:px-4">
            <label className="flex items-center gap-2">
              <span className="hidden sm:inline">Rows per page</span>
              <select aria-label="Rows per page" value={pageSize} className="h-8 rounded-lg border bg-card px-1 text-foreground"
                onChange={event => { setPageSize(Number(event.target.value)); setCurrentPage(1) }}>
                {[12, 24, 48, 96].map(size => <option key={size}>{size}</option>)}
              </select>
            </label>
            <div className="flex items-center gap-1">
              <span className="mr-1 tabular-nums">{pageStart + 1}–{pageStart + paginatedData.length} of {sortedData.length}</span>
              <Button size="icon" variant="outline" className="size-8 rounded-lg" aria-label="Previous page" disabled={currentPage === 1} onClick={() => setCurrentPage(currentPage - 1)}><ChevronLeft /></Button>
              {Array.from({ length: Math.min(totalPages, 3) }, (_, i) => pageWindow + i).map(num => (
                <Button key={num} variant={currentPage === num ? 'default' : 'outline'} size="icon"
                  className={cn('size-8 rounded-lg text-xs', currentPage !== num && 'hidden sm:inline-flex')}
                  aria-current={currentPage === num ? 'page' : undefined} onClick={() => setCurrentPage(num)}>{num}</Button>
              ))}
              <Button size="icon" variant="outline" className="size-8 rounded-lg" aria-label="Next page" disabled={currentPage === totalPages} onClick={() => setCurrentPage(currentPage + 1)}><ChevronRight /></Button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function RowDetails<T>({ columns, row, render }: { columns: ColumnDef<T>[]; row: T; render: (row: T, col: ColumnDef<T>) => React.ReactNode }) {
  return (
    <dl className="grid gap-3 rounded-xl bg-muted/60 p-3 text-xs [overflow-wrap:anywhere]">
      {columns.map(col => (
        <div key={String(col.accessor)} className="flex flex-wrap items-center justify-between gap-2">
          <dt className="text-muted-foreground">{col.header}</dt>
          <dd className="min-w-0 max-w-full">{render(row, col)}</dd>
        </div>
      ))}
    </dl>
  )
}

export function StatusPill({ status }: { status: string }) {
  const tone = /^(paid|published|approved|signed|completed|active|won|converted)$/i.test(status)
    ? 'bg-emerald-500'
    : /overdue|cancel|reject|lost|failed/i.test(status) ? 'bg-orange-600'
    : /pending|progress|revision|scheduled/i.test(status) ? 'bg-amber-500' : 'bg-zinc-400'
  return (
    <span className="inline-flex max-w-full items-center gap-1.5 rounded-full border bg-card px-2 py-0.5 text-[11px] font-medium capitalize text-foreground">
      <span className={cn('size-1.5 shrink-0 rounded-full', tone)} />{status}
    </span>
  )
}
