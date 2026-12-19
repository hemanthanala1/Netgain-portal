'use client'

import { summarizeReportResults } from '@/lib/ads/unified/result-scope.mjs'
import { LiveReport } from './live-report'
import { useState, useMemo, useId } from 'react'
import { downloadAuthorizedFile } from '@/lib/download-helper'
import { useToast } from '@/hooks/use-toast'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Table, TableHeader, TableBody, TableFooter, TableRow, TableHead, TableCell } from '@/components/ui/table'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import {
  Download,
  RotateCcw,
  Search,
  Filter,
  Layers,
  Users,
  BarChart3,
  Database,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Info,
  Calendar,
  Eye,
  CheckCircle2,
  TrendingDown,
  TrendingUp,
  Loader2,
  FileDown,
  Award
} from '@/components/ui/icons'
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip
} from 'recharts'
import type {
  AggregatedMetrics,
  EfficiencyMetric,
  FunnelStage,
  ParsedAdsReportData,
  ParsedAdsRow,
  TargetRange
} from '@/lib/ads/types'
import {
  aggregateRows,
  buildFunnelStages,
  compareDimensionLabels,
  formatters,
  getEfficiencyMetric,
  getTargetClass,
  groupRowsBy,
  isUnknownDimensionLabel,
  LEVEL_DEFS,
  parseTargetRange
} from '@/lib/ads/aggregator'
import { META_FIELDS } from '@/lib/ads/fields'

interface AdsDashboardProps {
  clientView?: boolean
  reportData: ParsedAdsReportData
  reportTitle?: string
  clientName?: string
  reportId?: string
  downloadUrl?: string
  isSample?: boolean
}

type DashboardView = 'overview' | 'audience' | 'table' | 'data'
type GroupLevel = 'campaign' | 'adset' | 'ad' | 'date'
type HeatMetric = 'spend' | 'res' | 'cost' | 'ctr'

const DATE_LEVEL_DEF = {
  label: 'Date',
  key: (r: ParsedAdsRow) => r.date || 'Undated',
  name: (r: ParsedAdsRow) => (r.date ? formatters.date(r.date) : 'Undated'),
  sub: (r: ParsedAdsRow) => (r.dateEnd && r.dateEnd !== r.date ? `Through ${formatters.date(r.dateEnd)}` : '')
}

function getActiveLevelDef(level: GroupLevel) {
  return level === 'date' ? DATE_LEVEL_DEF : LEVEL_DEFS[level]
}

function getAvailableGroupLevels(dim: any): GroupLevel[] {
  return (['campaign', 'adset', 'ad', 'date'] as GroupLevel[]).filter((lvl) => Boolean(dim?.[lvl]))
}

function resolveSafeGroupLevel(dim: any, groupLevel: GroupLevel): GroupLevel {
  const levels = getAvailableGroupLevels(dim)
  return levels.includes(groupLevel) ? groupLevel : (levels[0] || 'date')
}

function buildCampaignGroups(
  rows: ParsedAdsRow[],
  safeLevel: GroupLevel,
  has: any,
  search: string,
  sortKey: string,
  sortDir: number
) {
  const levelDef = getActiveLevelDef(safeLevel)
  const base = groupRowsBy(rows, levelDef.key, has).map(g => {
    const scope = summarizeReportResults(g.rows)
    return { ...g, reportedResults: scope.display ? g.results : null, resultLabel: scope.display ? scope.label : '' }
  })
  const filtered = search.trim()
    ? base.filter((g) => {
        const q = search.trim().toLowerCase()
        const name = levelDef.name(g.first) + ' ' + levelDef.sub(g.first)
        return name.toLowerCase().includes(q)
      })
    : base

  return [...filtered].sort((a, b) => {
    if (sortKey === 'name') {
      if (safeLevel === 'date') {
        const unkA = isUnknownDimensionLabel(String(a.key))
        const unkB = isUnknownDimensionLabel(String(b.key))
        if (unkA !== unkB) return unkA ? 1 : -1
        return sortDir * String(a.key).localeCompare(String(b.key))
      }
      return sortDir * compareDimensionLabels(levelDef.name(a.first), levelDef.name(b.first), false)
    }
    const x = (a as any)[sortKey]
    const y = (b as any)[sortKey]
    if (x == null && y == null) return 0
    if (x == null) return 1
    if (y == null) return -1
    return sortDir * (typeof x==='string'||typeof y==='string' ? String(x).localeCompare(String(y)) : x-y)
  })
}

export function AdsDashboard(props: AdsDashboardProps) {
  if (props.reportId && !props.isSample) {
    return <LiveReport key={props.reportId} reportId={props.reportId} clientView={props.clientView}
      reportTitle={props.reportTitle} downloadUrl={props.downloadUrl} Dashboard={PerformanceDashboard} />
  }
  return <PerformanceDashboard {...props} />
}

function PerformanceDashboard({
  reportData,
  reportTitle,
  clientName,
  actions,
  platformLabel,
  sheetPicker,
  sourceFields,
  downloadUrl,
  isSample = false
}: AdsDashboardProps & { actions?: React.ReactNode; platformLabel?: string; sheetPicker?: React.ReactNode; sourceFields?: React.ReactNode }) {
  const { toast } = useToast()
  const [downloadingRaw, setDownloadingRaw] = useState(false)
  // Navigation & active view state
  const [activeView, setActiveView] = useState<DashboardView>('overview')

  // Global Filter State
  const [selectedRange, setSelectedRange] = useState<string>('all')
  const [dateFrom, setDateFrom] = useState<string>('')
  const [dateTo, setDateTo] = useState<string>('')
  const [selectedCampaign, setSelectedCampaign] = useState<string>('all')
  const [selectedAge, setSelectedAge] = useState<string>('all')
  const [selectedGender, setSelectedGender] = useState<string>('all')

  // Target Range State
  const [targetMin, setTargetMin] = useState<string>('')
  const [targetMax, setTargetMax] = useState<string>('')

  // Table Level, Search & Sort State
  const [groupLevel, setGroupLevel] = useState<GroupLevel>(
    reportData.dim.campaign
      ? 'campaign'
      : reportData.dim.adset
      ? 'adset'
      : reportData.dim.ad
      ? 'ad'
      : 'date'
  )
  const [tableSearch, setTableSearch] = useState<string>('')
  const [sortKey, setSortKey] = useState<string>(
    reportData.dim.campaign || reportData.dim.adset || reportData.dim.ad ? 'spend' : 'name'
  )
  const [sortDir, setSortDir] = useState<number>(
    reportData.dim.campaign || reportData.dim.adset || reportData.dim.ad ? -1 : 1
  ) // -1 desc, 1 asc

  // Audience Heat Metric State
  const [heatMetric, setHeatMetric] = useState<HeatMetric>(getEfficiencyMetric(reportData.has) ? 'res' : 'spend')

  const currency = reportData.currency ?? '\u20B9'
  const target = useMemo<TargetRange>(() => ({ min: targetMin, max: targetMax }), [targetMin, targetMax])

  // Unique dimension values
  const campaigns = useMemo(() => {
    if (!reportData.dim.campaign) return []
    const s = new Set<string>()
    reportData.rows.forEach((r) => {
      if (r.campaign) s.add(r.campaign)
    })
    return Array.from(s).sort()
  }, [reportData])

  const ages = useMemo(() => {
    if (!reportData.dim.age) return []
    const s = new Set<string>()
    reportData.rows.forEach((r) => {
      if (r.age) s.add(r.age)
    })
    return Array.from(s).sort((a, b) => compareDimensionLabels(a, b, true))
  }, [reportData])

  const genders = useMemo(() => {
    if (!reportData.dim.gender) return []
    const s = new Set<string>()
    reportData.rows.forEach((r) => {
      if (r.gender) s.add(r.gender)
    })
    return Array.from(s).sort((a, b) => compareDimensionLabels(a, b, false))
  }, [reportData])

  // Date range calculation
  const rangeBounds = useMemo(() => {
    const dl = reportData.dateList
    if (dl.length < 2 || selectedRange === 'all') return { from: '', to: '' }
    const last = dl[dl.length - 1]

    const addDays = (iso: string, n: number) => {
      const d = new Date(iso + 'T00:00:00Z')
      d.setUTCDate(d.getUTCDate() + n)
      return d.toISOString().split('T')[0]
    }

    if (selectedRange === 'custom') return { from: dateFrom, to: dateTo }
    if (['7', '14', '30', '90'].includes(selectedRange)) {
      return { from: addDays(last, -(+selectedRange - 1)), to: last }
    }
    const y = +last.slice(0, 4)
    const m = +last.slice(5, 7)
    const pad = (n: number) => String(n).padStart(2, '0')

    if (selectedRange === 'month') {
      return { from: `${y}-${pad(m)}-01`, to: last }
    }
    if (selectedRange === 'lastmonth') {
      const py = m === 1 ? y - 1 : y
      const pm = m === 1 ? 12 : m - 1
      const endDay = new Date(py, pm, 0).getDate()
      return { from: `${py}-${pad(pm)}-01`, to: `${py}-${pad(pm)}-${pad(endDay)}` }
    }
    return { from: '', to: '' }
  }, [selectedRange, dateFrom, dateTo, reportData.dateList])

  // Filtered rows
  const filteredRows = useMemo(() => {
    const { from, to } = rangeBounds
    return reportData.rows.filter((r) => {
      if (selectedCampaign !== 'all' && r.campaign !== selectedCampaign) return false
      if (selectedAge !== 'all' && r.age !== selectedAge) return false
      if (selectedGender !== 'all' && r.gender !== selectedGender) return false
      if (from && r.date && r.date < from) return false
      if (to && (r.dateEnd || r.date) > to) return false
      return true
    })
  }, [reportData.rows, selectedCampaign, selectedAge, selectedGender, rangeBounds])

  // Aggregate totals for the filtered dataset
  const filteredTotal = useMemo(() => {
    return aggregateRows(filteredRows, reportData.has)
  }, [filteredRows, reportData.has])

  // Primary efficiency metric (CPL, CPR, CPP, CPLPV, CPC)
  const resultScope = useMemo(() => summarizeReportResults(filteredRows), [filteredRows])
  const eff = useMemo(() => {
    return getEfficiencyMetric({ ...reportData.has, results: reportData.has.results && resultScope.comparable })
  }, [reportData.has, resultScope.comparable])

  // Funnel stages
  const funnelStages = useMemo(() => {
    // An ad platform's generic results can represent unrelated events (e.g. reach).
    // Only compare link clicks with impressions; keep outcomes as separate KPIs.
    return reportData.has.clicksLink && (filteredTotal.clicks ?? 0) <= filteredTotal.impr
      ? buildFunnelStages(filteredTotal, { ...reportData.has, results: false, leads: false, purchases: false, lpv: false })
      : []
  }, [filteredTotal, reportData.has])

  // Reporting period text
  const periodSubtitle = useMemo(() => {
    const ds = filteredRows.map((r) => r.date).filter(Boolean).sort()
    if (!ds.length) return filteredRows.length ? 'Date unavailable' : 'No matching dates'
    const de = filteredRows.map((r) => r.dateEnd).filter(Boolean).sort()
    const a = ds[0]
    let b = de.length ? de[de.length - 1] : ds[ds.length - 1]
    if (b < ds[ds.length - 1]) b = ds[ds.length - 1]
    return a === b
      ? formatters.date(a)
      : `${formatters.date(a)} to ${formatters.date(b)}`
  }, [filteredRows])

  // Reset filters handler
  const handleResetFilters = () => {
    setSelectedRange('all')
    setDateFrom('')
    setDateTo('')
    setSelectedCampaign('all')
    setSelectedAge('all')
    setSelectedGender('all')
    setTargetMin('')
    setTargetMax('')
    setTableSearch('')
  }

  const handleExportFilteredCsv = () => {
    const levelDef = getActiveLevelDef(groupLevel)
    const grouped = buildCampaignGroups(filteredRows, groupLevel, reportData.has, activeView === 'table' ? tableSearch : '', sortKey, sortDir)
    const headers = [
      levelDef.label,
      'Spend',
      'Impressions',
      'Reach (row sum, not unique)',
      'Clicks',
      'CTR (%)',
      'CPC',
      'CPM',
      'Leads',
      'Cost/Lead',
      'Reported results',
      'Result type',
      'Cost/Result',
      'Purchases',
      'ROAS'
    ]
    const fmtCsvDec = (v: number | null | undefined) => {
      if (v == null || isNaN(v)) return ''
      if (v !== 0 && Math.abs(v) < 0.01) return String(Number(v.toFixed(6)))
      return v.toFixed(2)
    }
    const csvRows = grouped.map((g) => [
      levelDef.name(g.first).replace(/^(?=\s*[=+@-])/, "'"),
      g.spend.toFixed(2),
      reportData.has.impr ? Math.round(g.impr) : '',
      reportData.has.reach ? Math.round(g.reach) : '',
      g.clicks ?? '',
      g.ctr != null ? g.ctr.toFixed(2) : '',
      fmtCsvDec(g.cpc),
      fmtCsvDec(g.cpm),
      reportData.has.leads ? g.leads : '',
      fmtCsvDec(g.cpl),
      reportData.has.results ? (g.reportedResults ?? '') : '',
      g.resultLabel.replace(/^(?=\s*[=+@-])/, "'"),
      fmtCsvDec(g.cpr),
      reportData.has.purchases ? g.purchases : '',
      g.roas != null ? g.roas.toFixed(2) : ''
    ])
    const csvContent = [
      headers.join(','),
      ...csvRows.map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
    ].join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${(reportTitle || 'performance_report').replace(/[^a-zA-Z0-9_-]+/g, '_')}_${groupLevel}.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
    toast({ title: 'CSV Exported', description: `Exported ${grouped.length} ${levelDef.label.toLowerCase()} row(s).` })
  }

  return (
    <div className="space-y-6">
      {/* ── Top Header ── */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border/60 pb-5">
        <div className="min-w-0 flex-1 basis-72 [overflow-wrap:anywhere]">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl md:text-3xl font-black tracking-tight text-foreground">
              {reportTitle || (clientName ? `Performance Report: ${clientName}` : 'Performance Report Showcase')}
            </h1>
            {isSample ? (
              <Badge variant="outline" className="border-amber-500/50 bg-amber-500/10 text-amber-600 dark:text-amber-400 font-semibold px-2.5 py-0.5 text-xs">
                Sample Data
              </Badge>
            ) : (
              <Badge variant="outline" className="border-emerald-500/50 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-semibold px-2.5 py-0.5 text-xs">
                Live Report
              </Badge>
            )}
            <Badge variant="secondary" className="text-xs font-medium">
              {platformLabel || 'Performance Showcase'}
            </Badge>
          </div>
          <p className="text-xs md:text-sm text-muted-foreground mt-1 flex items-center gap-1.5 font-medium">
            <Calendar className="h-3.5 w-3.5 text-primary" /> {periodSubtitle} • {formatters.int(filteredRows.length)} rows analyzed
          </p>
        </div>

        {/* Top actions */}
        <div className="flex w-fit min-w-0 max-w-full flex-col items-start gap-2.5 lg:max-w-[60%] lg:items-end">
          <div className="flex max-w-full flex-wrap items-center gap-2 lg:justify-end">
          {filteredRows.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5 h-9 text-xs font-semibold"
              onClick={handleExportFilteredCsv}
            >
              <FileDown className="h-3.5 w-3.5 text-primary" />
              Export CSV
            </Button>
          )}
          {downloadUrl && !isSample && (
            <Button
              variant="outline"
              size="sm"
              className="gap-2 h-9 text-xs font-semibold"
              disabled={downloadingRaw}
              onClick={async () => {
                setDownloadingRaw(true)
                try {
                  await downloadAuthorizedFile(downloadUrl, reportTitle ? `${reportTitle}.xlsx` : undefined)
                } catch (err: any) {
                  toast({ title: 'Download Failed', description: err?.message || 'Unable to download report file.', variant: 'destructive' })
                } finally {
                  setDownloadingRaw(false)
                }
              }}
            >
              {downloadingRaw ? <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" /> : <Download className="h-3.5 w-3.5 text-primary" />}
              Raw file
            </Button>
          )}

          {actions}
          </div>
          {/* Navigation View Switcher */}
          <ToggleGroup
            type="single"
            value={activeView}
            onValueChange={(v) => { if (v) setActiveView(v as any) }}
            className="inline-flex h-auto w-fit max-w-full flex-wrap rounded-lg border border-border bg-muted/40 p-1 text-xs gap-0.5"
          >
            <ToggleGroupItem value="overview" size="sm" className="h-7 px-3 text-xs font-semibold data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-sm">
              Overview
            </ToggleGroupItem>
            {(isSample || reportData.dim.age || reportData.dim.gender) && <ToggleGroupItem value="audience" size="sm" className="h-7 px-3 text-xs font-semibold data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-sm">
              Audience
            </ToggleGroupItem>}
            <ToggleGroupItem value="table" size="sm" className="h-7 px-3 text-xs font-semibold data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-sm">
              {reportData.dim.campaign || reportData.dim.adset || reportData.dim.ad ? 'Campaigns & Ads' : 'Daily Breakdown'}
            </ToggleGroupItem>
            <ToggleGroupItem value="data" size="sm" className="h-7 px-3 text-xs font-semibold data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-sm">
              All Fields
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
      </div>

      {/* ── Demo only ── */}
      {isSample && (
        <div className="flex items-center gap-3 p-3.5 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-200 text-xs">
          <Info className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <span className="flex-1 font-medium">
            You are exploring sample Meta Ads demonstration data. Drop your client Ads Manager export to view authentic metrics.
          </span>
        </div>
      )}

      {/* ── Filters Bar ── */}
      <Card className="border-border bg-card/60 backdrop-blur-sm shadow-sm">
        <CardContent className="p-3.5">
          <div className="flex flex-wrap items-end gap-3">
            {sheetPicker}
            {/* Time frame */}
            {reportData.dateList.length > 1 ? (
              <div className="space-y-1">
                <Label className="text-[11px] text-muted-foreground font-semibold">Time Frame</Label>
                <Select value={selectedRange} onValueChange={setSelectedRange}>
                  <SelectTrigger aria-label="Time frame" className="h-8 rounded-full text-xs w-[140px] bg-background">
                    <SelectValue placeholder="All dates" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All dates in data</SelectItem>
                    <SelectItem value="7">Last 7 days</SelectItem>
                    <SelectItem value="14">Last 14 days</SelectItem>
                    <SelectItem value="30">Last 30 days</SelectItem>
                    <SelectItem value="90">Last 90 days</SelectItem>
                    <SelectItem value="month">This month</SelectItem>
                    <SelectItem value="lastmonth">Last month</SelectItem>
                    <SelectItem value="custom">Custom range</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <div className="text-[11px] text-muted-foreground flex items-center h-8">
                Single reporting window
              </div>
            )}

            {/* Custom Date Inputs */}
            {selectedRange === 'custom' && (
              <div className="grid max-w-full grid-cols-2 gap-2 [&>div]:min-w-0">
                <div className="space-y-1">
                  <Label className="text-[11px] text-muted-foreground font-semibold">From</Label>
                  <Input
                    type="date"
                    aria-label="Start date" max={dateTo || undefined}
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    className="h-8 min-w-0 w-full max-w-[125px] bg-background text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-muted-foreground font-semibold">To</Label>
                  <Input
                    type="date"
                    aria-label="End date" min={dateFrom || undefined}
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    className="h-8 min-w-0 w-full max-w-[125px] bg-background text-xs"
                  />
                </div>
              </div>
            )}

            {/* Campaign Filter */}
            {campaigns.length > 0 && (
              <div className="space-y-1">
                <Label className="text-[11px] text-muted-foreground font-semibold">Campaign</Label>
                <Select value={selectedCampaign} onValueChange={setSelectedCampaign}>
                  <SelectTrigger aria-label="Campaign" title={selectedCampaign === 'all' ? 'All campaigns' : selectedCampaign} className="h-8 rounded-full text-xs max-w-[200px] bg-background truncate">
                    <SelectValue placeholder="All campaigns" />
                  </SelectTrigger>
                  <SelectContent className="max-h-60">
                    <SelectItem value="all">All campaigns</SelectItem>
                    {campaigns.map((c) => (
                      <SelectItem key={c} value={c} title={c} className="whitespace-normal [overflow-wrap:anywhere]">
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* Age Filter */}
            {ages.length > 0 && (
              <div className="space-y-1">
                <Label className="text-[11px] text-muted-foreground font-semibold">Age</Label>
                <Select value={selectedAge} onValueChange={setSelectedAge}>
                  <SelectTrigger aria-label="Age" className="h-8 rounded-full text-xs w-[110px] bg-background">
                    <SelectValue placeholder="All ages" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All ages</SelectItem>
                    {ages.map((a) => (
                      <SelectItem key={a} value={a}>
                        {a}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* Gender Filter */}
            {genders.length > 0 && (
              <div className="space-y-1">
                <Label className="text-[11px] text-muted-foreground font-semibold">Gender</Label>
                <Select value={selectedGender} onValueChange={setSelectedGender}>
                  <SelectTrigger aria-label="Gender" className="h-8 rounded-full text-xs w-[110px] bg-background capitalize">
                    <SelectValue placeholder="All genders" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All genders</SelectItem>
                    {genders.map((g) => (
                      <SelectItem key={g} value={g} className="capitalize">
                        {g}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="flex-1" />

            {/* Target Efficiency Range */}
            {eff && (
              <div className="flex items-center gap-1.5">
                <div className="space-y-1">
                  <Label className="text-[11px] text-muted-foreground font-semibold">
                    Target {eff.label} ({currency})
                  </Label>
                  <div className="flex items-center gap-1">
                    <Input
                      type="number"
                      aria-label="Minimum target cost" min="0" step="any" placeholder="min"
                      value={targetMin}
                      onChange={(e) => setTargetMin(e.target.value)}
                      className="h-8 text-xs w-[70px] bg-background"
                    />
                    <span className="text-xs text-muted-foreground">–</span>
                    <Input
                      type="number"
                      aria-label="Maximum target cost" min="0" step="any" placeholder="max"
                      value={targetMax}
                      onChange={(e) => setTargetMax(e.target.value)}
                      className="h-8 text-xs w-[70px] bg-background"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Reset Button */}
            <Button
              variant="ghost"
              size="sm"
              onClick={handleResetFilters}
              className="h-8 text-xs text-muted-foreground hover:text-foreground gap-1.5"
            >
              <RotateCcw className="h-3 w-3" /> Reset
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* ── Active View Rendering ── */}
      {filteredRows.length === 0 ? (
        <div className="p-12 text-center rounded-xl border border-dashed border-border bg-card/40">
          <p className="text-sm font-semibold text-foreground">No rows match the selected filters</p>
          <p className="text-xs text-muted-foreground mt-1">
            Try adjusting your date range, campaign, or audience filters.
          </p>
          <Button variant="outline" size="sm" onClick={handleResetFilters} className="mt-4 text-xs">
            Reset Filters
          </Button>
        </div>
      ) : activeView === 'overview' ? (
        <OverviewSection
          filteredTotal={filteredTotal}
          filteredRows={filteredRows}
          resultScope={resultScope}
          has={reportData.has}
          dim={reportData.dim}
          eff={eff}
          funnelStages={funnelStages}
          target={target}
          currency={currency}
        />
      ) : activeView === 'audience' ? (
        <AudienceSection
          rows={filteredRows}
          tot={filteredTotal}
          dim={reportData.dim}
          has={reportData.has}
          eff={eff}
          heatMetric={heatMetric}
          onHeatMetricChange={setHeatMetric}
          currency={currency}
        />
      ) : activeView === 'table' ? (
        <CampaignsTableSection
          rows={filteredRows}
          tot={filteredTotal}
          has={reportData.has}
          dim={reportData.dim}
          eff={eff}
          groupLevel={groupLevel}
          onGroupLevelChange={setGroupLevel}
          search={tableSearch}
          onSearchChange={setTableSearch}
          sortKey={sortKey}
          sortDir={sortDir}
          onSort={(key) => {
            if (sortKey === key) {
              setSortDir((d) => d * -1)
            } else {
              setSortKey(key)
              setSortDir(key === 'name' ? 1 : -1)
            }
          }}
          target={target}
          currency={currency}
        />
      ) : (
        <div className="space-y-3">
          {sourceFields}
          {sourceFields ? <details className="rounded-xl border p-3">
            <summary className="cursor-pointer font-medium">Saved column mapping</summary>
            <AllFieldsSection reportData={reportData} />
          </details> : <AllFieldsSection reportData={reportData} />}
        </div>
      )}
    </div>
  )
}

/* =========================================================================
   1. OVERVIEW VIEW COMPONENT
   ========================================================================= */

function OverviewSection({
  filteredTotal,
  filteredRows,
  resultScope,
  has,
  dim,
  eff,
  funnelStages,
  target,
  currency
}: {
  filteredTotal: AggregatedMetrics
  filteredRows: ParsedAdsRow[]
  resultScope: ReturnType<typeof summarizeReportResults>
  has: any
  dim: any
  eff: EfficiencyMetric | null
  funnelStages: FunnelStage[]
  target: TargetRange
  currency: string
}) {
  const [trendMetric, setTrendMetric] = useState<'clicks' | 'impr' | 'results'>(has.hasClicks ? 'clicks' : has.impr ? 'impr' : 'results')
  const canShowOutcomeTrend = has.leads || has.purchases || (has.showResults && resultScope.display)
  const outcomeLabel = has.leads ? 'Leads' : has.purchases ? 'Purchases' : resultScope.label
  const shownTrendMetric = trendMetric==='results'&&!canShowOutcomeTrend ? (has.hasClicks?'clicks':'impr') : trendMetric
  const trendLabel = shownTrendMetric==='clicks' ? (has.clicksLink?'Link Clicks':'Clicks') : shownTrendMetric==='impr' ? 'Impressions' : outcomeLabel
  const lvl: GroupLevel | null = dim.campaign
    ? 'campaign'
    : dim.adset
    ? 'adset'
    : dim.ad
    ? 'ad'
    : dim.date
    ? 'date'
    : null

  const activeDef = lvl ? getActiveLevelDef(lvl) : null

  // Top spending campaigns / groups / days for horizontal bar breakdown
  const topGroups = useMemo(() => {
    if (!activeDef || !has.spend) return []
    const gs = groupRowsBy(filteredRows, activeDef.key, has)
    return gs.sort((a, b) => b.spend - a.spend).slice(0, 10)
  }, [filteredRows, activeDef, has])

  const maxGroupSpend = topGroups.length ? topGroups[0].spend || 1 : 1

  // Chronological daily performance series when date dimension exists
  const dailySeries = useMemo(() => {
    if (!dim.date) return []
    const dailyRows = filteredRows.filter(r => r.date && (!r.dateEnd || r.dateEnd === r.date))
    const grouped = groupRowsBy(dailyRows, (r) => r.date || 'Undated', has)
      .filter((g) => g.key !== 'Undated')
      .sort((a, b) => a.key.localeCompare(b.key))
    return grouped.map((g) => ({
      date: g.key,
      label: formatters.date(g.key),
      spend: Math.round(g.spend * 100) / 100,
      clicks: Math.round(g.clicks || 0),
      impr: Math.round(g.impr || 0),
      results: has.leads ? g.leads : has.purchases ? g.purchases : summarizeReportResults(g.rows).display ? g.results : null,
      ctr: g.ctr != null ? Math.round(g.ctr * 100) / 100 : 0
    }))
  }, [filteredRows, dim.date, has])

  const highlights = useMemo(() => {
    const items: { label: string; value: string; sub: string }[] = []
    if (topGroups.length > 0 && activeDef) {
      const top = topGroups[0]
      items.push({
        label: lvl === 'date' ? 'Peak Spend Day' : `Top Spend ${activeDef.label}`,
        value: activeDef.name(top.first),
        sub: `${formatters.inr(top.spend, currency)} (${filteredTotal.spend ? Math.round((top.spend / filteredTotal.spend) * 100) : 0}% of total)`
      })
    }
    if (eff && topGroups.length > 1 && activeDef) {
      const candidates = topGroups.filter((g) => g[eff.key] != null && (g[eff.res] as number) > 0)
      if (candidates.length > 0) {
        const best = [...candidates].sort((a, b) => ((a[eff.key] as number) || 0) - ((b[eff.key] as number) || 0))[0]
        items.push({
          label: `Best ${eff.label}`,
          value: formatters.inr2(best[eff.key] as number, currency),
          sub: `${activeDef.name(best.first)} (${formatters.int(best[eff.res] as number)} ${eff.resLabel.toLowerCase()})`
        })
      }
    }
    if (dailySeries.length >= 2) {
      const bestCtrDay = [...dailySeries].sort((a, b) => b.ctr - a.ctr)[0]
      if (bestCtrDay && bestCtrDay.ctr > 0) {
        items.push({
          label: 'Highest CTR day',
          value: `${bestCtrDay.ctr.toFixed(2)}% CTR`,
          sub: `${bestCtrDay.label} • ${formatters.int(bestCtrDay.clicks)} clicks`
        })
      }
    }
    return items
  }, [topGroups, activeDef, lvl, eff, dailySeries, currency, filteredTotal.spend])

  return (
    <div className="space-y-6">
      {/* ── Funnel Visualization ── */}
      {funnelStages.length >= 2 && (
        <Card className="border-border bg-card shadow-sm overflow-hidden">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-bold flex flex-wrap gap-2 items-center justify-between">
              <span>Impressions to Link Clicks</span>
              <span className="text-xs font-normal text-muted-foreground">
                {funnelStages.map((s) => s.label).join(' → ')}
              </span>
            </CardTitle>
            <CardDescription className="text-xs">
              Compare reported impressions, link clicks and click-through rate. Illustration not to scale.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-2">
            <FunnelSvg stages={funnelStages} currency={currency} />
          </CardContent>
        </Card>
      )}

      {/* ── Key Figures (KPI Grid) ── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
        {has.spend && (
          <KPICard
            label="Amount Spent"
            value={formatters.inr2(filteredTotal.spend, currency)}
            sub="Total ad spend"
          />
        )}
        {has.leads && (
          <>
            <KPICard
              label="Leads"
              value={formatters.int(filteredTotal.leads)}
              sub="Reported leads"
            />
            <KPICard
              label="Cost Per Lead"
              value={formatters.inr2(filteredTotal.cpl, currency)}
              sub="Spend / leads"
              targetClass={getTargetClass(
                filteredTotal.cpl,
                filteredTotal.cpl,
                1,
                target
              )}
            />
          </>
        )}
        {has.showResults && resultScope.display && (
          <KPICard label={resultScope.label} value={formatters.int(filteredTotal.results)}
            sub={resultScope.missing?'Result type incomplete':resultScope.nonUnique?'Row sum · not unique people':'Reported by the source'} />
        )}
        {has.showResults && filteredTotal.cpr != null && resultScope.comparable && (
          <KPICard label="Cost Per Result" value={formatters.inr2(filteredTotal.cpr, currency)}
            sub={'Spend / '+resultScope.label.toLowerCase()}
            targetClass={getTargetClass(filteredTotal.cpr,filteredTotal.cpr,1,target)} />
        )}
        {has.purchases && (
          <>
            <KPICard
              label="Purchases"
              value={formatters.int(filteredTotal.purchases)}
              sub="Completed purchases"
            />
            <KPICard
              label="Cost Per Purchase"
              value={formatters.inr2(filteredTotal.cpp, currency)}
              sub="Spend / purchases"
            />
          </>
        )}
        {filteredTotal.roas != null && (
          <KPICard
            label="ROAS"
            value={formatters.x(filteredTotal.roas)}
            sub="Return on ad spend"
            highlight={filteredTotal.roas >= 2}
          />
        )}
        {has.impr && (
          <KPICard
            label="Impressions"
            value={formatters.int(filteredTotal.impr)}
            sub="Total times ad displayed"
          />
        )}
        {has.reach && (
          <KPICard
            label="Reach (row sum)"
            value={formatters.int(filteredTotal.reach)}
            sub="Not deduplicated across rows"
          />
        )}
        {filteredTotal.freq != null && (
          <KPICard label="Frequency" value={formatters.dec(filteredTotal.freq)} sub="Impressions per person for this source row" />
        )}
        {filteredTotal.clicks != null && (
          <KPICard
            label={has.clicksLink ? 'Link Clicks' : 'Clicks'}
            value={formatters.int(filteredTotal.clicks)}
            sub="User interactions"
          />
        )}
        {filteredTotal.ctr != null && (
          <KPICard
            label="CTR"
            value={formatters.pct(filteredTotal.ctr)}
            sub="Click-through rate"
          />
        )}
        {filteredTotal.cpc != null && (
          <KPICard
            label="CPC"
            value={formatters.inr2(filteredTotal.cpc, currency)}
            sub="Cost per click"
          />
        )}
        {filteredTotal.cpm != null && (
          <KPICard
            label="CPM"
            value={formatters.inr2(filteredTotal.cpm, currency)}
            sub="Cost per 1,000 impr"
          />
        )}
        {has.lpv && (
          <>
            <KPICard
              label="Landing Page Views"
              value={formatters.int(filteredTotal.lpv)}
              sub={
                filteredTotal.lpvRate != null
                  ? `${formatters.dec(filteredTotal.lpvRate)}% of clicks`
                  : 'Page loads'
              }
            />
            <KPICard
              label="Cost Per LPV"
              value={formatters.inr2(filteredTotal.cplpv, currency)}
              sub="Cost per page view"
            />
          </>
        )}
      </div>

      {has.showResults && resultScope.hasResults && (!resultScope.comparable || !resultScope.display) && (
        <details className="rounded-xl border border-border bg-card px-3.5 py-2.5" open={!resultScope.display||undefined}>
          <summary className="cursor-pointer text-sm font-semibold">Results by campaign and type</summary>
          <p className="mt-1 text-xs text-muted-foreground">Different outcomes aren’t combined or ranked. Untyped counts stay separate; reach is not deduplicated.</p>
          <ul className="mt-2 divide-y divide-border text-xs">
            {resultScope.groups.map(group=>(
              <li key={group.campaign} className="flex flex-wrap justify-between gap-1.5 py-2">
                <span className="min-w-0 break-words font-medium">{group.campaign}</span>
                <span className="text-muted-foreground">
                  {[...group.types.map((type: {label: string; value: number; nonUnique: boolean})=>formatters.int(type.value)+' '+type.label+(type.nonUnique?' (row sum)':'')),
                    ...(group.untyped ? [formatters.int(group.untyped)+' type unavailable'] : [])].join(' · ') || 'No typed events reported'}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {/* ── Efficiency Highlights Strip ── */}
      {highlights.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {highlights.map((h, i) => (
            <Card key={i} className="border-border bg-card/80 shadow-sm">
              <CardContent className="p-3.5 flex items-start gap-2.5">
                <div className="p-2 rounded-lg bg-primary/10 text-primary shrink-0">
                  <Award className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{h.label}</p>
                  <p className="text-sm font-bold text-foreground mt-0.5 [overflow-wrap:anywhere]" title={h.value}>{h.value}</p>
                  <p className="text-[11px] text-muted-foreground break-words">{h.sub}</p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* ── Daily Performance Trend Chart ── */}
      {dailySeries.length >= 2 && (
        <Card className="border-border bg-card shadow-sm">
          <CardHeader className="pb-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-primary" />
                <span>Daily Spend &amp; Performance Trend</span>
              </CardTitle>
              <CardDescription className="text-xs">
                Day-by-day trajectory across {dailySeries.length} reporting days ({dailySeries[0].label} – {dailySeries[dailySeries.length - 1].label}).
              </CardDescription>
            </div>
            <ToggleGroup
              type="single"
              value={shownTrendMetric}
              onValueChange={(v) => { if (v) setTrendMetric(v as any) }}
              className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5 text-[11px] gap-0.5 self-start sm:self-auto"
            >
              {has.hasClicks && (
                <ToggleGroupItem value="clicks" size="sm" className="h-6 px-2.5 text-[11px] font-semibold data-[state=on]:bg-background data-[state=on]:text-foreground">
                  Clicks
                </ToggleGroupItem>
              )}
              {has.impr && (
                <ToggleGroupItem value="impr" size="sm" className="h-6 px-2.5 text-[11px] font-semibold data-[state=on]:bg-background data-[state=on]:text-foreground">
                  Impressions
                </ToggleGroupItem>
              )}
              {canShowOutcomeTrend && (
                <ToggleGroupItem value="results" size="sm" className="h-6 px-2.5 text-[11px] font-semibold data-[state=on]:bg-background data-[state=on]:text-foreground">
                  {outcomeLabel}
                </ToggleGroupItem>
              )}
            </ToggleGroup>
          </CardHeader>
          <CardContent className="pt-2">
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={dailySeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="adsSpendAreaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10B981" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#10B981" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="currentColor" className="text-border/50" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 10 }}
                    tickLine={false}
                    axisLine={false}
                    minTickGap={18}
                    className="fill-muted-foreground"
                  />
                  <YAxis
                    yAxisId="left"
                    tick={{ fontSize: 10 }}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v) => `${currency}${formatters.compact(Number(v))}`}
                    className="fill-muted-foreground"
                    width={62}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    tick={{ fontSize: 10 }}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v) => formatters.compact(Number(v))}
                    className="fill-muted-foreground"
                    width={52}
                  />
                  <RechartsTooltip
                    payloadUniqBy={item => item.dataKey ?? item.name}
                    contentStyle={{
                      backgroundColor: 'hsl(var(--card))',
                      borderColor: 'hsl(var(--border))',
                      borderRadius: '0.5rem',
                      fontSize: '12px',
                      color: 'hsl(var(--foreground))'
                    }}
                    formatter={(value: any, name: any) => {
                      if (name === 'Spend') return [formatters.inr2(Number(value), currency), 'Spend']
                      return [formatters.int(Number(value)), String(name)]
                    }}
                  />
                  <Area
                    yAxisId="left"
                    type="monotone"
                    dataKey="spend"
                    name="Spend"
                    stroke="#10B981"
                    strokeWidth={2}
                    fill="url(#adsSpendAreaGrad)"
                  />
                  <Bar
                    yAxisId="right"
                    dataKey={shownTrendMetric}
                    name={trendLabel}
                    fill="#D4AF37"
                    radius={[3, 3, 0, 0]}
                    barSize={14}
                    opacity={0.75}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey={shownTrendMetric}
                    name={trendLabel}
                    stroke="#C084FC"
                    strokeWidth={2}
                    dot={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Budget breakdown */}
      <div className="grid grid-cols-1 gap-6">
        {/* Budget by Campaign / Day */}
        <Card className="border-border bg-card shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-bold flex items-center justify-between">
              <span>{lvl === 'date' ? 'Top Spend Days' : `Budget by ${activeDef ? activeDef.label : 'Campaign'}`}</span>
              <span className="text-xs font-normal text-muted-foreground">Top 10 allocations</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 pt-1">
            {topGroups.length === 0 ? (
              <p className="text-xs text-muted-foreground py-4">No groups available.</p>
            ) : (
              topGroups.map((g) => {
                const name = activeDef ? activeDef.name(g.first) : g.key
                const share = filteredTotal.spend ? (g.spend / filteredTotal.spend) * 100 : 0
                return (
                  <div key={g.key} className="space-y-1">
                    <div className="flex justify-between items-center text-xs">
                      <span className="font-semibold text-foreground min-w-0 [overflow-wrap:anywhere]" title={name}>
                        {name}
                      </span>
                      <div className="flex items-center gap-2 tabular-nums-lining shrink-0">
                        <span className="text-foreground font-bold">
                          {formatters.inr(g.spend, currency)}
                        </span>
                        <span className="text-muted-foreground text-[11px] w-9 text-right">
                          {Math.round(share)}%
                        </span>
                      </div>
                    </div>
                    {/* Progress track */}
                    <div className="h-2 w-full rounded-full bg-muted/60 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-emerald-600 dark:bg-emerald-500 transition-all duration-500"
                        style={{ width: `${Math.min(100, (g.spend / maxGroupSpend) * 100)}%` }}
                      />
                    </div>
                    {eff && g[eff.res] != null && (
                      <p className="text-[10px] text-muted-foreground">
                        {formatters.int(g[eff.res] as number)} {eff.resLabel.toLowerCase()}
                        {g[eff.key] != null && ` at ${formatters.inr2(g[eff.key] as number, currency)} each`}
                      </p>
                    )}
                  </div>
                )
              })
            )}
          </CardContent>
        </Card>


      </div>
    </div>
  )
}

/* =========================================================================
   2. AUDIENCE VIEW COMPONENT
   ========================================================================= */

function AudienceSection({
  rows,
  tot,
  dim,
  has,
  eff,
  heatMetric,
  onHeatMetricChange,
  currency
}: {
  rows: ParsedAdsRow[]
  tot: AggregatedMetrics
  dim: any
  has: any
  eff: EfficiencyMetric | null
  heatMetric: HeatMetric
  onHeatMetricChange: (m: HeatMetric) => void
  currency: string
}) {
  const ageOn = dim.age
  const genOn = dim.gender

  const ages = useMemo(() => {
    if (!ageOn) return ['All ages']
    const s = new Set<string>()
    rows.forEach((r) => s.add(r.age || 'Unknown'))
    return Array.from(s).sort((a, b) => compareDimensionLabels(a, b, true))
  }, [rows, ageOn])

  const gens = useMemo(() => {
    if (!genOn) return ['All genders']
    const s = new Set<string>()
    rows.forEach((r) => s.add(r.gender || 'Unknown'))
    return Array.from(s).sort((a, b) => compareDimensionLabels(a, b, false))
  }, [rows, genOn])

  const getMetricVal = (agg: AggregatedMetrics) => {
    if (heatMetric === 'spend') return agg.spend
    if (heatMetric === 'res') return eff ? (agg[eff.res] as number) : 0
    if (heatMetric === 'cost') return eff ? (agg[eff.key] as number) : 0
    return agg.ctr
  }

  const formatMetricVal = (v: number | null) => {
    if (heatMetric === 'spend') return formatters.inr(v, currency)
    if (heatMetric === 'res') return formatters.int(v)
    if (heatMetric === 'cost') return formatters.inr2(v, currency)
    return formatters.pct(v)
  }

  // Cell calculations
  const { cellMap, allVals } = useMemo(() => {
    const map = new Map<string, AggregatedMetrics>()
    const vals: number[] = []

    ages.forEach((a) => {
      gens.forEach((g) => {
        const matching = rows.filter((r) => {
          const matchAge = !ageOn || (r.age || 'Unknown') === a
          const matchGen = !genOn || (r.gender || 'Unknown') === g
          return matchAge && matchGen
        })
        if (matching.length) {
          const agg = aggregateRows(matching, has)
          map.set(`${a}|${g}`, agg)
          const v = getMetricVal(agg)
          if (v != null && v > 0) vals.push(v)
        }
      })
    })

    return { cellMap: map, allVals: vals }
  }, [rows, ages, gens, ageOn, genOn, heatMetric, has, eff])

  if (!ageOn && !genOn) {
    return (
      <Card className="border-border p-8 text-center bg-card">
        <p className="text-sm font-semibold text-foreground">No Age or Gender Breakdowns in Export</p>
        <p className="text-xs text-muted-foreground mt-1 max-w-md mx-auto">
          In Ads Manager, add Breakdown &gt; Delivery &gt; Age &amp; Gender, and export again to enable cross-demographic heatmap analysis.
        </p>
      </Card>
    )
  }

  const minVal = allVals.length ? Math.min(...allVals) : 0
  const maxVal = allVals.length ? Math.max(...allVals) : 1

  return (
    <div className="space-y-6">
      {/* Age & Gender Heatmap Card */}
      <Card className="border-border bg-card shadow-sm">
        <CardHeader className="pb-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base font-bold">Age and Gender Breakdown</CardTitle>
            <CardDescription className="text-xs">
              Cross-demographic efficiency matrix with relative intensity shading.
            </CardDescription>
          </div>

          {/* Metric Selector Chips */}
          <ToggleGroup
            type="single"
            value={heatMetric}
            onValueChange={(v) => { if (v) onHeatMetricChange(v as any) }}
            className="inline-flex h-auto w-fit max-w-full flex-wrap rounded-lg border border-border bg-muted/40 p-1 text-xs gap-0.5"
          >
            {has.spend && (
              <ToggleGroupItem value="spend" size="sm" className="h-7 px-2.5 text-xs font-semibold data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-sm">
                Amount Spent
              </ToggleGroupItem>
            )}
            {eff && (
              <ToggleGroupItem value="res" size="sm" className="h-7 px-2.5 text-xs font-semibold data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-sm">
                {eff.resLabel}
              </ToggleGroupItem>
            )}
            {eff && (
              <ToggleGroupItem value="cost" size="sm" className="h-7 px-2.5 text-xs font-semibold data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-sm">
                {eff.label}
              </ToggleGroupItem>
            )}
            {has.hasClicks && (
              <ToggleGroupItem value="ctr" size="sm" className="h-7 px-2.5 text-xs font-semibold data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-sm">
                CTR
              </ToggleGroupItem>
            )}
          </ToggleGroup>
        </CardHeader>
        <CardContent>
          <div className="rounded-lg border border-border overflow-hidden">
            <Table className="text-xs text-left">
              <TableHeader className="bg-muted/70 text-foreground font-semibold border-b border-border">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="py-2.5 px-3 h-auto text-xs font-semibold text-foreground">Age Group</TableHead>
                  {gens.map((g) => (
                    <TableHead key={g} className="py-2.5 px-3 h-auto text-center capitalize text-xs font-semibold text-foreground">
                      {g}
                    </TableHead>
                  ))}
                  {gens.length > 1 && <TableHead className="py-2.5 px-3 h-auto text-center text-xs font-semibold text-foreground">Total</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-border">
                {ages.map((a) => {
                  const rowMatching = rows.filter((r) => !ageOn || (r.age || 'Unknown') === a)
                  const rowAgg = aggregateRows(rowMatching, has)
                  const rowVal = getMetricVal(rowAgg)

                  return (
                    <TableRow key={a} className="hover:bg-muted/30">
                      <TableCell className="py-2.5 px-3 font-semibold text-foreground whitespace-nowrap">
                        {a}
                      </TableCell>
                      {gens.map((g) => {
                        const cellAgg = cellMap.get(`${a}|${g}`)
                        const v = cellAgg ? getMetricVal(cellAgg) : null
                        let opacity = 0
                        if (v != null && maxVal > minVal) {
                          const norm = (v - minVal) / (maxVal - minVal)
                          opacity = heatMetric === 'cost' ? 1 - norm : norm
                        }

                        return (
                          <TableCell
                            key={g}
                            className="py-2.5 px-3 text-center transition-colors"
                            style={{
                              backgroundColor:
                                v != null && v > 0
                                  ? `rgba(16, 185, 129, ${Math.max(0.08, opacity * 0.45)})`
                                  : undefined
                            }}
                          >
                            <span className="font-semibold text-foreground tabular-nums-lining">
                              {formatMetricVal(v)}
                            </span>
                            {cellAgg && heatMetric !== 'spend' && cellAgg.spend > 0 && (
                              <span className="block text-[10px] text-muted-foreground tabular-nums-lining">
                                {formatters.inr(cellAgg.spend, currency)}
                              </span>
                            )}
                          </TableCell>
                        )
                      })}
                      {gens.length > 1 && (
                        <TableCell className="py-2.5 px-3 text-center font-bold bg-muted/40 tabular-nums-lining">
                          {formatMetricVal(rowVal)}
                        </TableCell>
                      )}
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
          <p className="text-[11px] text-muted-foreground mt-2">
            {heatMetric === 'cost' ? 'Darker tint marks lower cost per result.' : 'Darker tint marks higher volume / rate.'}
          </p>
        </CardContent>
      </Card>

      {/* Dimension Bars: Placement & Region */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {dim.placement && (
          <DimensionBarsCard
            title="Placement & Platform"
            rows={rows}
            dimKey="placement"
            eff={eff}
            tot={tot}
            currency={currency}
          />
        )}
        {dim.region && (
          <DimensionBarsCard
            title="Geographic Region"
            rows={rows}
            dimKey="region"
            eff={eff}
            tot={tot}
            currency={currency}
          />
        )}
      </div>
    </div>
  )
}

function DimensionBarsCard({
  title,
  rows,
  dimKey,
  eff,
  tot,
  currency
}: {
  title: string
  rows: ParsedAdsRow[]
  dimKey: keyof ParsedAdsRow
  eff: EfficiencyMetric | null
  tot: AggregatedMetrics
  currency: string
}) {
  const groups = useMemo(() => {
    const gs = groupRowsBy(rows, (r) => String(r[dimKey] || 'Unknown'))
    return gs
      .sort((a, b) => {
        const unkA = isUnknownDimensionLabel(a.key)
        const unkB = isUnknownDimensionLabel(b.key)
        if (unkA !== unkB) return unkA ? 1 : -1
        return b.spend - a.spend
      })
      .slice(0, 10)
  }, [rows, dimKey])

  const maxSpend = groups.length ? groups[0].spend || 1 : 1

  return (
    <Card className="border-border bg-card shadow-sm">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-bold">{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 pt-1">
        {groups.map((g) => {
          const share = tot.spend ? (g.spend / tot.spend) * 100 : 0
          return (
            <div key={g.key} className="space-y-1">
              <div className="flex justify-between items-center text-xs">
                <span className="font-semibold text-foreground truncate max-w-[200px]" title={g.key}>
                  {g.key}
                </span>
                <span className="tabular-nums-lining text-foreground font-bold">
                  {formatters.inr(g.spend, currency)}{' '}
                  <span className="text-[10px] text-muted-foreground font-normal">({Math.round(share)}%)</span>
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-muted/60 overflow-hidden">
                <div
                  className="h-full rounded-full bg-primary"
                  style={{ width: `${(g.spend / maxSpend) * 100}%` }}
                />
              </div>
            </div>
          )
        })}
      </CardContent>
    </Card>
  )
}

/* =========================================================================
   3. CAMPAIGNS & ADS TABLE VIEW COMPONENT
   ========================================================================= */

function CampaignsTableSection({
  rows,
  tot,
  has,
  dim,
  eff,
  groupLevel,
  onGroupLevelChange,
  search,
  onSearchChange,
  sortKey,
  sortDir,
  onSort,
  target,
  currency
}: {
  rows: ParsedAdsRow[]
  tot: AggregatedMetrics
  has: any
  dim: any
  eff: EfficiencyMetric | null
  groupLevel: GroupLevel
  onGroupLevelChange: (lvl: GroupLevel) => void
  search: string
  onSearchChange: (s: string) => void
  sortKey: string
  sortDir: number
  onSort: (k: string) => void
  target: TargetRange
  currency: string
}) {
  const availableLevels = getAvailableGroupLevels(dim)
  const safeLevel = resolveSafeGroupLevel(dim, groupLevel)
  const L = getActiveLevelDef(safeLevel)

  // Grouped rows
  const groups = useMemo(
    () => buildCampaignGroups(rows, resolveSafeGroupLevel(dim, groupLevel), has, search, sortKey, sortDir),
    [rows, dim, groupLevel, has, search, sortKey, sortDir]
  )

  // Columns definition based on active source measures
  const cols = useMemo(() => {
    const c: { k: string; label: string; fmt: (v: any) => string }[] = []
    if (has.spend) c.push({ k: 'spend', label: 'Spent', fmt: (v) => formatters.inr2(v, currency) })
    if (has.impr) c.push({ k: 'impr', label: 'Impressions', fmt: formatters.int })
    if (has.reach) c.push({ k: 'reach', label: 'Reach (row sum)', fmt: formatters.int })
    if (has.reach && has.impr) c.push({ k: 'freq', label: 'Frequency', fmt: formatters.dec })
    if (has.hasClicks) c.push({ k: 'clicks', label: has.clicksLink ? 'Link Clicks' : 'Clicks', fmt: formatters.int })
    if (has.hasClicks && has.impr) c.push({ k: 'ctr', label: 'CTR', fmt: formatters.pct })
    if (has.hasClicks && has.spend) c.push({ k: 'cpc', label: 'CPC', fmt: (v) => formatters.inr2(v, currency) })
    if (has.impr && has.spend) c.push({ k: 'cpm', label: 'CPM', fmt: (v) => formatters.inr2(v, currency) })
    if (has.lpv) c.push({ k: 'lpv', label: 'LP Views', fmt: formatters.int })
    if (has.lpv && has.spend) c.push({ k: 'cplpv', label: 'Cost/LPV', fmt: (v) => formatters.inr2(v, currency) })
    if (has.leads) c.push({ k: 'leads', label: 'Leads', fmt: formatters.int })
    if (has.leads && has.spend) c.push({ k: 'cpl', label: 'Cost/Lead', fmt: (v) => formatters.inr2(v, currency) })
    if (has.showResults) {
      c.push({ k: 'reportedResults', label: 'Reported results', fmt: formatters.int })
      c.push({ k: 'resultLabel', label: 'Result type', fmt: (v) => v || '—' })
    }
    if (has.showResults && has.spend) c.push({ k: 'cpr', label: 'Cost/Result', fmt: (v) => formatters.inr2(v, currency) })
    if (has.purchases) c.push({ k: 'purchases', label: 'Purchases', fmt: formatters.int })
    if (has.purchases && has.spend) c.push({ k: 'cpp', label: 'Cost/Purchase', fmt: (v) => formatters.inr2(v, currency) })
    if (has.revenue && has.spend) c.push({ k: 'roas', label: 'ROAS', fmt: formatters.x })
    return c
  }, [has, currency])

  const avgCost = eff ? (tot[eff.key] as number) : null

  return (
    <Card className="border-border bg-card shadow-sm">
      <CardHeader className="pb-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <CardTitle className="text-base font-bold">
            {safeLevel === 'date' && availableLevels.length === 1
              ? 'Day-by-Day Performance Breakdown'
              : 'Campaigns, Ad Sets, Ads & Daily Breakdown'}
          </CardTitle>
          <CardDescription className="text-xs">
            Multi-tier performance analysis with sticky header and sortable recalculated metrics.
          </CardDescription>
        </div>

        {/* Level Switcher & Search */}
        <div className="flex items-center gap-2 flex-wrap">
          <ToggleGroup
            type="single"
            value={safeLevel}
            onValueChange={(v) => { if (v) onGroupLevelChange(v as any) }}
            className="inline-flex h-auto w-fit max-w-full flex-wrap rounded-lg border border-border bg-muted/40 p-1 text-xs gap-0.5"
          >
            {availableLevels.map((lvl) => (
              <ToggleGroupItem
                key={lvl}
                value={lvl}
                size="sm"
                className="h-7 px-3 text-xs font-semibold capitalize data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-sm"
              >
                {lvl === 'date' ? 'Daily' : `${getActiveLevelDef(lvl).label}s`}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>

          <div className="relative">
            <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              placeholder="Search by name..."
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              className="h-8 text-xs pl-8 w-[180px] bg-background"
            />
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <div className="rounded-lg border border-border overflow-hidden">
          <Table className="text-xs text-right">
            <TableHeader className="bg-muted/70 text-foreground font-semibold sticky top-0 border-b border-border">
              <TableRow className="hover:bg-transparent">
                <TableHead
                  onClick={() => onSort('name')}
                  className="py-2.5 px-3 h-auto text-left sticky left-0 bg-muted/90 backdrop-blur-sm z-10 cursor-pointer select-none text-xs font-semibold text-foreground"
                >
                  <div className="flex items-center gap-1.5">
                    <span>{L.label}</span>
                    {sortKey === 'name' && (
                      sortDir === 1 ? <ArrowUp className="h-3 w-3 text-primary" /> : <ArrowDown className="h-3 w-3 text-primary" />
                    )}
                  </div>
                </TableHead>
                {cols.map((c) => (
                  <TableHead
                    key={c.k}
                    onClick={() => onSort(c.k)}
                    className="py-2.5 px-3 h-auto cursor-pointer select-none hover:bg-muted whitespace-nowrap text-xs font-semibold text-foreground text-right"
                  >
                    <div className="flex items-center justify-end gap-1">
                      <span>{c.label}</span>
                      {sortKey === c.k && (
                        sortDir === 1 ? <ArrowUp className="h-3 w-3 text-primary" /> : <ArrowDown className="h-3 w-3 text-primary" />
                      )}
                    </div>
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody className="divide-y divide-border">
              {groups.map((g) => {
                const name = L.name(g.first)
                const sub = L.sub(g.first)
                const share = tot.spend ? g.spend / tot.spend : 0

                return (
                  <TableRow key={g.key} className="hover:bg-muted/40 transition-colors">
                    <TableCell className="py-2 px-3 text-left sticky left-0 bg-card z-10 max-w-[240px] whitespace-normal">
                      <span className="font-semibold text-foreground block [overflow-wrap:anywhere]" title={name}>
                        {name}
                      </span>
                      {sub && (
                        <span className="text-[10px] text-muted-foreground block [overflow-wrap:anywhere]" title={sub}>
                          {sub}
                        </span>
                      )}
                    </TableCell>
                    {cols.map((c) => {
                      const val = (g as any)[c.k]
                      let highlightClass = ''
                      if (eff && c.k === eff.key) {
                        highlightClass = getTargetClass(val, avgCost, share, target)
                      }

                      return (
                        <TableCell
                          key={c.k}
                          className={`py-2 px-3 whitespace-nowrap tabular-nums-lining ${
                            highlightClass === 'good'
                              ? 'text-emerald-600 dark:text-emerald-400 font-bold'
                              : highlightClass === 'bad'
                              ? 'text-red-600 dark:text-red-400 font-bold'
                              : highlightClass === 'warn'
                              ? 'text-amber-600 dark:text-amber-400 font-bold'
                              : 'text-foreground'
                          }`}
                        >
                          {c.fmt(val)}
                        </TableCell>
                      )
                    })}
                  </TableRow>
                )
              })}
            </TableBody>
            {/* Totals Footer */}
            <TableFooter className="bg-muted/60 font-bold border-t-2 border-border text-foreground">
              <TableRow className="hover:bg-transparent">
                <TableCell className="py-2.5 px-3 text-left sticky left-0 bg-muted/90 z-10">
                  All Shown ({formatters.int(groups.length)} {L.label.toLowerCase()}s)
                </TableCell>
                {cols.map((c) => (
                  <TableCell key={c.k} className="py-2.5 px-3 tabular-nums-lining">
                    {c.fmt((tot as any)[c.k])}
                  </TableCell>
                ))}
              </TableRow>
            </TableFooter>
          </Table>
        </div>
        <p className="text-[11px] text-muted-foreground mt-2">
          Rate &amp; cost metrics in the footer are recalculated from overall totals to ensure mathematical accuracy.
        </p>
      </CardContent>
    </Card>
  )
}

/* =========================================================================
   4. ALL FIELDS (DATA INSPECTOR) VIEW COMPONENT
   ========================================================================= */

function AllFieldsSection({ reportData }: { reportData: ParsedAdsReportData }) {
  const { mapping, legacy } = reportData as ParsedAdsReportData & { mapping?: [string, string][]; legacy?: boolean }
  if (mapping) return (
    <Card className="overflow-hidden border-border bg-card shadow-sm">
      <CardHeader>
        <CardTitle className="text-base">All Fields</CardTitle>
        <CardDescription className="text-xs">
          {legacy ? 'Fields available in this saved report.' : 'Column mapping for the selected worksheet.'}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Table className="text-xs">
          <TableHeader><TableRow>
            <TableHead>{legacy ? 'Saved field' : 'Column in export'}</TableHead>
            <TableHead>Report field</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {mapping.map(([field, label], i) => (
              <TableRow key={i}><TableCell>{field}</TableCell><TableCell>{label}</TableCell></TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  )
  const groups: Record<string, typeof META_FIELDS> = {}
  META_FIELDS.forEach((f) => {
    if (!groups[f.g]) groups[f.g] = []
    groups[f.g].push(f)
  })

  let foundCount = 0

  return (
    <div className="space-y-6">
      <Card className="border-border bg-card shadow-sm">
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-bold">Standard Meta Ads Columns Ingested</CardTitle>
          <CardDescription className="text-xs">
            Full audit of Meta Ads Manager schema mapping and column detection status.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="rounded-lg border border-border overflow-hidden">
            <Table className="text-xs text-left">
              <TableHeader className="bg-muted/70 text-foreground font-semibold border-b border-border">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="py-2.5 px-3 h-auto text-xs font-semibold text-foreground">Field Name</TableHead>
                  <TableHead className="py-2.5 px-3 h-auto text-xs font-semibold text-foreground">Category</TableHead>
                  <TableHead className="py-2.5 px-3 h-auto text-xs font-semibold text-foreground">Header in Upload</TableHead>
                  <TableHead className="py-2.5 px-3 h-auto text-xs font-semibold text-foreground">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-border">
                {Object.entries(groups).map(([groupName, fields]) =>
                  fields.map((f, i) => {
                    const colIdx = reportData.map[f.k]
                    const isFound = colIdx != null
                    if (isFound) foundCount++

                    return (
                      <TableRow key={f.k} className="hover:bg-muted/20">
                        <TableCell className="py-2 px-3 font-medium text-foreground">{f.label}</TableCell>
                        <TableCell className="py-2 px-3 text-muted-foreground">{i === 0 ? groupName : ''}</TableCell>
                        <TableCell className="py-2 px-3 font-mono text-muted-foreground">
                          {isFound ? reportData.headers[colIdx] : '—'}
                        </TableCell>
                        <TableCell className="py-2 px-3">
                          {isFound ? (
                            <Badge variant="outline" className="text-[10px] bg-emerald-500/10 text-emerald-600 border-emerald-500/30">
                              {f.derived ? 'Recalculated' : 'Ingested'}
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-[10px] bg-muted text-muted-foreground border-border">
                              Not Present
                            </Badge>
                          )}
                        </TableCell>
                      </TableRow>
                    )
                  })
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Raw Rows Preview */}
      <Card className="border-border bg-card shadow-sm">
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-bold">Raw Export Row Preview</CardTitle>
          <CardDescription className="text-xs">
            First {formatters.int(reportData.rawRows.length)} rows preserved from original upload.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="max-h-[380px] overflow-auto rounded-lg border border-border">
            <Table className="text-xs text-left">
              <TableHeader className="bg-muted text-foreground font-semibold sticky top-0">
                <TableRow className="hover:bg-transparent">
                  {reportData.headers.map((h, i) => (
                    <TableHead key={i} className="py-2 px-3 h-auto whitespace-nowrap border-b border-border text-xs font-semibold text-foreground">
                      {h}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-border font-mono text-[11px]">
                {reportData.rawRows.slice(0, 50).map((r, ri) => (
                  <TableRow key={ri} className="hover:bg-muted/30">
                    {reportData.headers.map((_, ci) => (
                      <TableCell key={ci} className="py-1.5 px-3 whitespace-nowrap text-muted-foreground">
                        {r[ci] != null ? String(r[ci]) : '—'}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

/* =========================================================================
   FUNNEL SVG RENDERER (Ported from artifact ribbon curve)
   ========================================================================= */

function FunnelSvg({ stages, currency }: { stages: FunnelStage[]; currency: string }) {
  const gradient = useId()
  const n = stages.length
  if (n < 2) return null

  const W = 1000
  const cy = 135
  const padX = 80
  const maxV = Math.log(1 + Math.max(...stages.map((s) => s.v)))
  const half = stages.map((s) => 12 + 48 * (Math.log(1 + s.v) / maxV))
  const xs = stages.map((_, i) => padX + (i * (W - 2 * padX)) / (n - 1))

  let d = `M ${xs[0]} ${cy - half[0]}`
  for (let i = 1; i < n; i++) {
    const dx = (xs[i] - xs[i - 1]) * 0.5
    d += ` C ${xs[i - 1] + dx} ${cy - half[i - 1]} ${xs[i] - dx} ${cy - half[i]} ${xs[i]} ${cy - half[i]}`
  }
  d += ` L ${xs[n - 1]} ${cy + half[n - 1]}`
  for (let i = n - 1; i > 0; i--) {
    const dx = (xs[i] - xs[i - 1]) * 0.5
    d += ` C ${xs[i] - dx} ${cy + half[i]} ${xs[i - 1] + dx} ${cy + half[i - 1]} ${xs[i - 1]} ${cy + half[i - 1]}`
  }
  d += ' Z'

  return (
    <div className="w-full">
      {/* Desktop Ribbon SVG */}
      <div className="hidden sm:block w-full">
        <svg
          viewBox="0 0 1000 270"
          className="w-full h-auto"
          role="img"
          aria-label="Conversion Funnel Ribbon"
        >
          <defs>
            <linearGradient id={gradient} x1="0" x2="1" y1="0" y2="0">
              <stop offset="0%" stopColor="#14472C" />
              <stop offset="65%" stopColor="#2F8A55" />
              <stop offset="100%" stopColor="#C79A1E" />
            </linearGradient>
          </defs>

          {/* Guidelines and Stage Labels */}
          {stages.map((s, j) => (
            <g key={j}>
              <line
                x1={xs[j]}
                y1={64}
                x2={xs[j]}
                y2={cy - half[j] - 4}
                stroke="currentColor"
                strokeOpacity={0.15}
                strokeWidth={1}
                strokeDasharray="3 3"
              />
              <text
                x={xs[j]}
                y={22}
                textAnchor="middle"
                className="text-[13px] fill-muted-foreground font-sans font-medium"
              >
                {s.label}
              </text>
              <text
                x={xs[j]}
                y={52}
                textAnchor="middle"
                className="text-[26px] fill-foreground font-black font-sans tracking-tight"
              >
                {formatters.compact(s.v)}
              </text>
            </g>
          ))}

          {/* Ribbon Path */}
          <path d={d} fill={`url(#${gradient})`} opacity={0.92} />

          {/* Cost and Step Conversion Rates */}
          {stages.map((s, j) => (
            <g key={`sub-${j}`}>
              {s.cost != null && (
                <text
                  x={xs[j]}
                  y={224}
                  textAnchor="middle"
                  className="text-[12px] fill-muted-foreground font-medium"
                >
                  {formatters.inr2(s.cost, currency)} {s.per}
                </text>
              )}
              {j > 0 && stages[j - 1].v > 0 && (() => {
                const prev = stages[j - 1]
                const ratioPct = (s.v / prev.v) * 100
                const isRatioExceeding = s.v > prev.v
                return (
                  <g>
                    <text
                      x={(xs[j] + xs[j - 1]) / 2}
                      y={252}
                      textAnchor="middle"
                      className="text-[15px] fill-emerald-600 dark:text-emerald-400 font-bold"
                    >
                      {isRatioExceeding ? `${(s.v / prev.v).toFixed(2)}x` : formatters.pct(ratioPct)}
                    </text>
                    <text
                      x={(xs[j] + xs[j - 1]) / 2}
                      y={266}
                      textAnchor="middle"
                      className="text-[10px] fill-muted-foreground font-medium"
                    >
                      {isRatioExceeding
                        ? `per ${prev.label.toLowerCase().replace(/s$/, '')}`
                        : s.verb
                        ? `of ${prev.label.toLowerCase()} ${s.verb}`
                        : ''}
                    </text>
                  </g>
                )
              })()}
            </g>
          ))}
        </svg>
      </div>

      {/* Mobile Stacked Funnel */}
      <div className="block sm:hidden space-y-3">
        {stages.map((s, j) => {
          const prev = j > 0 ? stages[j - 1] : null
          const rate = prev && prev.v > 0 ? (s.v / prev.v) * 100 : null
          const maxRaw = Math.max(...stages.map((st) => st.v)) || 1
          const pctWidth = Math.max(8, (s.v / maxRaw) * 100)

          return (
            <div key={j} className="space-y-1.5 p-3 rounded-lg bg-muted/30 border border-border">
              {rate != null && prev && (
                <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold mb-1">
                  ↓{' '}
                  {s.v > prev.v
                    ? `${(s.v / prev.v).toFixed(2)}x per ${prev.label.toLowerCase().replace(/s$/, '')}`
                    : `${formatters.pct(rate)} converted from ${prev.label.toLowerCase()}`}
                </p>
              )}
              <div className="flex justify-between items-center text-xs">
                <span className="font-semibold text-foreground">{s.label}</span>
                <span className="font-bold tabular-nums-lining">{formatters.int(s.v)}</span>
              </div>
              <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-700 to-amber-500"
                  style={{ width: `${pctWidth}%` }}
                />
              </div>
              {s.cost != null && (
                <p className="text-[10px] text-muted-foreground">
                  {formatters.inr2(s.cost, currency)} {s.per}
                </p>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

/* =========================================================================
   KPI CARD COMPONENT
   ========================================================================= */

function KPICard({
  label,
  value,
  sub,
  highlight,
  targetClass
}: {
  label: string
  value: string
  sub?: React.ReactNode
  highlight?: boolean
  targetClass?: '' | 'good' | 'warn' | 'bad'
}) {
  return (
    <Card className="border-border bg-card shadow-sm hover:shadow transition-shadow">
      <CardContent className="p-3.5">
        <p className="text-[11px] text-muted-foreground font-semibold tracking-tight">{label}</p>
        <p
          className={`text-lg sm:text-2xl font-black tracking-tight mt-1 [overflow-wrap:anywhere] ${
            targetClass === 'good'
              ? 'text-emerald-600 dark:text-emerald-400'
              : targetClass === 'bad'
              ? 'text-red-600 dark:text-red-400'
              : targetClass === 'warn'
              ? 'text-amber-600 dark:text-amber-400'
              : highlight
              ? 'text-primary'
              : 'text-foreground'
          }`}
        >
          {value}
        </p>
        {sub && <p className="text-[10px] text-muted-foreground mt-0.5">{sub}</p>}
      </CardContent>
    </Card>
  )
}
