'use client'

import * as React from 'react'
import { Calendar, Plus, Trash2, Edit, Repeat, Wallet, CheckCircle2 } from '@/components/ui/icons'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table'
import { formatCurrency } from '@/lib/utils'
import {
  BudgetMode,
  MonthlyBudgetEntry,
  formatMonthKeyLabel,
  getCurrentMonthKey,
  getProjectBudgetSummary,
  isValidMonthKey,
  removeMonthlyBudgetEntry,
  upsertMonthlyBudgetEntry,
} from '@/lib/project-budget'

export interface MonthlyBudgetDraft {
  month: string
  budget: string
  spent: string
  notes: string
}

export function createDefaultMonthlyDraft(now: Date = new Date()): MonthlyBudgetDraft {
  return {
    month: getCurrentMonthKey(now),
    budget: '',
    spent: '',
    notes: '',
  }
}

export function mergeMonthlyDraftIfPresent(
  entries: MonthlyBudgetEntry[],
  draft?: MonthlyBudgetDraft | null
): MonthlyBudgetEntry[] {
  if (!draft || !isValidMonthKey(draft.month)) return entries
  const hasBudget = draft.budget.trim() !== '' && Number(draft.budget) >= 0
  const hasSpent = draft.spent.trim() !== '' && Number(draft.spent) > 0
  if (!hasBudget && !hasSpent) return entries

  return upsertMonthlyBudgetEntry(entries, {
    month: draft.month.trim(),
    budget: Number(draft.budget) || 0,
    spent: Number(draft.spent) || 0,
    notes: draft.notes.trim() || undefined,
  })
}

interface MonthlyBudgetEditorProps {
  budgetMode: BudgetMode
  onBudgetModeChange: (mode: BudgetMode) => void
  fixedBudget: string | number
  onFixedBudgetChange: (val: string) => void
  fixedSpent?: string | number
  onFixedSpentChange?: (val: string) => void
  showFixedSpent?: boolean
  monthlyBudgets: MonthlyBudgetEntry[]
  onMonthlyBudgetsChange: (entries: MonthlyBudgetEntry[]) => void
  draft?: MonthlyBudgetDraft
  onDraftChange?: (draft: MonthlyBudgetDraft) => void
  compact?: boolean
}

export function MonthlyBudgetEditor({
  budgetMode,
  onBudgetModeChange,
  fixedBudget,
  onFixedBudgetChange,
  fixedSpent,
  onFixedSpentChange,
  showFixedSpent = false,
  monthlyBudgets,
  onMonthlyBudgetsChange,
  draft: controlledDraft,
  onDraftChange,
  compact = false,
}: MonthlyBudgetEditorProps) {
  const [internalDraft, setInternalDraft] = React.useState<MonthlyBudgetDraft>(() => createDefaultMonthlyDraft())
  const draft = controlledDraft ?? internalDraft
  const setDraft = onDraftChange ?? setInternalDraft

  const currentMonthKey = getCurrentMonthKey()
  const existingForDraftMonth = monthlyBudgets.find((e) => e.month === draft.month)
  const summary = getProjectBudgetSummary({
    budgetMode,
    monthlyBudgets,
    budget: Number(fixedBudget) || 0,
    spent: Number(fixedSpent) || 0,
  })

  const handleCommitMonth = () => {
    if (!isValidMonthKey(draft.month)) return
    const parsedBudget = Number(draft.budget)
    if (draft.budget.trim() === '' || Number.isNaN(parsedBudget) || parsedBudget < 0) return
    const next = upsertMonthlyBudgetEntry(monthlyBudgets, {
      month: draft.month.trim(),
      budget: parsedBudget,
      spent: Number(draft.spent) || 0,
      notes: draft.notes.trim() || undefined,
    })
    onMonthlyBudgetsChange(next)
    setDraft({
      ...draft,
      budget: '',
      spent: '',
      notes: '',
    })
  }

  const handleEditRow = (entry: MonthlyBudgetEntry) => {
    setDraft({
      month: entry.month,
      budget: String(entry.budget ?? 0),
      spent: entry.spent ? String(entry.spent) : '',
      notes: entry.notes || '',
    })
  }

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <Label className={compact ? 'text-[10px]' : 'text-xs font-semibold'}>Budget Structure</Label>
        <Select value={budgetMode} onValueChange={(v) => onBudgetModeChange(v as BudgetMode)}>
          <SelectTrigger className={compact ? 'h-8 text-xs' : 'h-9 text-xs'}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="fixed" className="text-xs">
              Fixed (One-Time Project Budget)
            </SelectItem>
            <SelectItem value="recurring_monthly" className="text-xs">
              Recurring Monthly Budget (Ongoing / Retainer)
            </SelectItem>
          </SelectContent>
        </Select>
      </div>

      {budgetMode === 'fixed' ? (
        <div className={showFixedSpent ? 'grid grid-cols-2 gap-2' : 'space-y-1.5'}>
          <div className="space-y-1">
            <Label className={compact ? 'text-[10px]' : 'text-xs font-semibold'}>Budget (₹)</Label>
            <Input
              type="number"
              min="0"
              placeholder="e.g. 150000"
              value={fixedBudget}
              onChange={(e) => onFixedBudgetChange(e.target.value)}
              className={compact ? 'h-8 text-xs bg-muted/30' : 'h-9 text-xs'}
            />
          </div>
          {showFixedSpent && onFixedSpentChange && (
            <div className="space-y-1">
              <Label className={compact ? 'text-[10px]' : 'text-xs font-semibold'}>Spent (₹)</Label>
              <Input
                type="number"
                min="0"
                placeholder="0"
                value={fixedSpent ?? 0}
                onChange={(e) => onFixedSpentChange(e.target.value)}
                className={compact ? 'h-8 text-xs bg-muted/30' : 'h-9 text-xs'}
              />
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <Repeat className="h-3.5 w-3.5 text-primary dark:text-orchid" />
              <span>Monthly Budget Entries</span>
            </div>
            <Badge variant="outline" className="text-[10px] tabular-nums-lining border-primary/30 text-primary dark:text-orchid">
              Cumulative: {formatCurrency(summary.totalBudget)} ({summary.monthCount} {summary.monthCount === 1 ? 'mo' : 'mos'})
            </Badge>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label className="text-[10px] text-muted-foreground">Month</Label>
              <Input
                type="month"
                value={draft.month}
                onChange={(e) => setDraft({ ...draft, month: e.target.value })}
                className="h-8 text-xs bg-card"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[10px] text-muted-foreground">Budget for Month (₹)</Label>
              <Input
                type="number"
                min="0"
                placeholder="e.g. 50000"
                value={draft.budget}
                onChange={(e) => setDraft({ ...draft, budget: e.target.value })}
                className="h-8 text-xs bg-card"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[10px] text-muted-foreground">Month Spend (₹, optional)</Label>
              <Input
                type="number"
                min="0"
                placeholder="0"
                value={draft.spent}
                onChange={(e) => setDraft({ ...draft, spent: e.target.value })}
                className="h-8 text-xs bg-card"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[10px] text-muted-foreground">Notes (optional)</Label>
              <Input
                placeholder="e.g. Meta Ads + SEO push"
                value={draft.notes}
                onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                className="h-8 text-xs bg-card"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[10px] text-muted-foreground">
              Adding a new month preserves all previous months&apos; budgets and spend data.
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleCommitMonth}
              disabled={!isValidMonthKey(draft.month) || draft.budget.trim() === '' || Number(draft.budget) < 0}
              className="h-7 px-2.5 text-[11px] border-primary/30 text-primary dark:text-orchid hover:bg-primary/10"
            >
              <Plus className="h-3 w-3 mr-1" />
              {existingForDraftMonth ? `Update ${formatMonthKeyLabel(draft.month)}` : `Add ${formatMonthKeyLabel(draft.month)}`}
            </Button>
          </div>

          {monthlyBudgets.length > 0 && (
            <div className="space-y-1.5 pt-1 border-t border-border/70 max-h-48 overflow-y-auto pr-1">
              {monthlyBudgets.map((entry) => {
                const isCurr = entry.month === currentMonthKey
                const spentVal = Number(entry.spent) || 0
                return (
                  <div
                    key={entry.month}
                    className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-2.5 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-semibold text-foreground">{formatMonthKeyLabel(entry.month)}</span>
                        {isCurr && (
                          <Badge variant="outline" className="text-[9px] h-4 px-1.5 border-emerald-500/30 text-emerald-700 dark:text-emerald-400">
                            Current
                          </Badge>
                        )}
                      </div>
                      <p className="text-[10px] text-muted-foreground tabular-nums-lining truncate">
                        Budget: <span className="font-semibold text-foreground">{formatCurrency(entry.budget)}</span>
                        {spentVal > 0 ? ` · Spent: ${formatCurrency(spentVal)}` : ''}
                        {entry.notes ? ` · ${entry.notes}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6 text-muted-foreground hover:text-primary dark:hover:text-orchid"
                        onClick={() => handleEditRow(entry)}
                        title={`Edit ${formatMonthKeyLabel(entry.month)}`}
                      >
                        <Edit className="h-3 w-3" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6 text-destructive hover:text-destructive hover:bg-destructive/10"
                        onClick={() => onMonthlyBudgetsChange(removeMonthlyBudgetEntry(monthlyBudgets, entry.month))}
                        title={`Remove ${formatMonthKeyLabel(entry.month)}`}
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

interface MonthlyBudgetLedgerCardProps {
  budgetMode?: BudgetMode
  monthlyBudgets?: MonthlyBudgetEntry[]
  fallbackBudget?: number
  fallbackSpent?: number
  editable?: boolean
  saving?: boolean
  onSaveEntries?: (nextEntries: MonthlyBudgetEntry[], actionSummary: string) => Promise<void> | void
}

export function MonthlyBudgetLedgerCard({
  budgetMode = 'fixed',
  monthlyBudgets = [],
  fallbackBudget = 0,
  fallbackSpent = 0,
  editable = false,
  saving = false,
  onSaveEntries,
}: MonthlyBudgetLedgerCardProps) {
  const [addingOpen, setAddingOpen] = React.useState(false)
  const [draft, setDraft] = React.useState<MonthlyBudgetDraft>(() => createDefaultMonthlyDraft())

  const summary = getProjectBudgetSummary({
    budgetMode,
    monthlyBudgets,
    budget: fallbackBudget,
    spent: fallbackSpent,
  })
  const currentMonthKey = getCurrentMonthKey()

  if (summary.mode !== 'recurring_monthly' && summary.entries.length === 0) {
    return null
  }

  const existingForDraft = summary.entries.find((e) => e.month === draft.month)

  const handleSaveDraft = async () => {
    if (!onSaveEntries || !isValidMonthKey(draft.month)) return
    const parsedBudget = Number(draft.budget)
    if (draft.budget.trim() === '' || Number.isNaN(parsedBudget) || parsedBudget < 0) return

    const nextEntries = upsertMonthlyBudgetEntry(summary.entries, {
      month: draft.month.trim(),
      budget: parsedBudget,
      spent: Number(draft.spent) || 0,
      notes: draft.notes.trim() || undefined,
    })

    const verb = existingForDraft ? 'Updated' : 'Added'
    await onSaveEntries(
      nextEntries,
      `${verb} ${formatMonthKeyLabel(draft.month)} monthly budget: ${formatCurrency(parsedBudget)}`
    )
    setDraft(createDefaultMonthlyDraft())
    setAddingOpen(false)
  }

  const handleRemoveMonth = async (monthKey: string) => {
    if (!onSaveEntries) return
    const nextEntries = removeMonthlyBudgetEntry(summary.entries, monthKey)
    await onSaveEntries(nextEntries, `Removed ${formatMonthKeyLabel(monthKey)} budget entry`)
  }

  const handleStartEdit = (entry: MonthlyBudgetEntry) => {
    setDraft({
      month: entry.month,
      budget: String(entry.budget ?? 0),
      spent: entry.spent ? String(entry.spent) : '',
      notes: entry.notes || '',
    })
    setAddingOpen(true)
  }

  return (
    <Card className="bg-card border-border min-w-0">
      <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border">
        <div className="space-y-0.5">
          <CardTitle className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-2">
            <Wallet className="h-3.5 w-3.5 text-primary dark:text-orchid" />
            Monthly Budget &amp; Spend History
          </CardTitle>
          <CardDescription className="text-[11px] text-muted-foreground tabular-nums-lining">
            Cumulative: <strong className="text-foreground">{formatCurrency(summary.totalBudget)}</strong> across{' '}
            <strong className="text-foreground">{summary.monthCount}</strong> {summary.monthCount === 1 ? 'month' : 'months'}
            {summary.totalRecordedSpent > 0 && (
              <> · Recorded Spend: <strong className="text-foreground">{formatCurrency(summary.totalRecordedSpent)}</strong></>
            )}
          </CardDescription>
        </div>

        {editable && onSaveEntries && (
          <Button
            type="button"
            variant={addingOpen ? 'outline' : 'gold'}
            size="sm"
            className="h-7 text-xs gap-1.5 shrink-0"
            onClick={() => {
              if (!addingOpen) setDraft(createDefaultMonthlyDraft())
              setAddingOpen(!addingOpen)
            }}
          >
            {addingOpen ? 'Close' : <><Plus className="h-3.5 w-3.5" /> Add / Update Month</>}
          </Button>
        )}
      </CardHeader>

      <CardContent className="pt-4 space-y-4">
        {editable && addingOpen && onSaveEntries && (
          <div className="rounded-xl border border-border bg-muted/25 p-3 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <div className="space-y-1">
                <Label className="text-[10px] text-muted-foreground">Month *</Label>
                <Input
                  type="month"
                  value={draft.month}
                  onChange={(e) => setDraft({ ...draft, month: e.target.value })}
                  className="h-8 text-xs bg-card"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[10px] text-muted-foreground">Monthly Budget (₹) *</Label>
                <Input
                  type="number"
                  min="0"
                  placeholder="e.g. 60000"
                  value={draft.budget}
                  onChange={(e) => setDraft({ ...draft, budget: e.target.value })}
                  className="h-8 text-xs bg-card"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[10px] text-muted-foreground">Spent This Month (₹)</Label>
                <Input
                  type="number"
                  min="0"
                  placeholder="0"
                  value={draft.spent}
                  onChange={(e) => setDraft({ ...draft, spent: e.target.value })}
                  className="h-8 text-xs bg-card"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[10px] text-muted-foreground">Notes / Scope</Label>
                <Input
                  placeholder="e.g. Search + Meta Ads"
                  value={draft.notes}
                  onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                  className="h-8 text-xs bg-card"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[10px] text-muted-foreground flex items-center gap-1">
                <CheckCircle2 className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                {existingForDraft
                  ? `Updates only ${formatMonthKeyLabel(draft.month)} without changing other months.`
                  : `Creates a new entry for ${formatMonthKeyLabel(draft.month)} while keeping previous months intact.`}
              </span>
              <Button
                type="button"
                variant="gold"
                size="sm"
                disabled={saving || !isValidMonthKey(draft.month) || draft.budget.trim() === '' || Number(draft.budget) < 0}
                onClick={handleSaveDraft}
                className="h-7 text-xs px-3"
              >
                {saving ? 'Saving...' : existingForDraft ? `Save ${formatMonthKeyLabel(draft.month)}` : `Add ${formatMonthKeyLabel(draft.month)}`}
              </Button>
            </div>
          </div>
        )}

        {summary.entries.length === 0 ? (
          <div className="py-6 text-center text-xs text-muted-foreground">
            <Calendar className="h-5 w-5 mx-auto mb-1.5 opacity-60" />
            No monthly budget periods logged yet. Add a month above to preserve each month&apos;s budget history separately.
          </div>
        ) : (
          <div className="rounded-lg border border-border overflow-x-auto">
            <Table scrollLabel="Monthly budget ledger" className="text-xs min-w-[540px]">
              <TableHeader>
                <TableRow className="border-b border-border bg-muted/30 hover:bg-muted/30">
                  <TableHead className="py-2 px-3 h-auto font-semibold text-xs">Month</TableHead>
                  <TableHead className="py-2 px-3 h-auto text-right font-semibold text-xs">Allocated Budget</TableHead>
                  <TableHead className="py-2 px-3 h-auto text-right font-semibold text-xs">Recorded Spend</TableHead>
                  <TableHead className="py-2 px-3 h-auto text-right font-semibold text-xs">Remaining</TableHead>
                  <TableHead className="py-2 px-3 h-auto font-semibold text-xs">Notes</TableHead>
                  {editable && onSaveEntries && (
                    <TableHead className="py-2 px-3 h-auto text-right font-semibold text-xs">Actions</TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-border/60">
                {summary.entries.map((entry) => {
                  const spentVal = Number(entry.spent) || 0
                  const rem = entry.budget - spentVal
                  const isCurr = entry.month === currentMonthKey
                  return (
                    <TableRow key={entry.month} className="hover:bg-muted/20">
                      <TableCell className="py-2.5 px-3 font-medium text-foreground">
                        <div className="flex items-center gap-1.5">
                          <span>{formatMonthKeyLabel(entry.month)}</span>
                          {isCurr && (
                            <Badge variant="outline" className="text-[9px] h-4 px-1.5 border-emerald-500/30 text-emerald-700 dark:text-emerald-400">
                              Current
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="py-2.5 px-3 text-right font-semibold text-primary dark:text-orchid tabular-nums-lining">
                        {formatCurrency(entry.budget)}
                      </TableCell>
                      <TableCell className="py-2.5 px-3 text-right text-muted-foreground tabular-nums-lining">
                        {formatCurrency(spentVal)}
                      </TableCell>
                      <TableCell className={`py-2.5 px-3 text-right font-semibold tabular-nums-lining ${rem < 0 ? 'text-destructive' : 'text-emerald-700 dark:text-emerald-400'}`}>
                        {rem < 0 ? `-${formatCurrency(Math.abs(rem))}` : formatCurrency(rem)}
                      </TableCell>
                      <TableCell className="py-2.5 px-3 text-muted-foreground max-w-[200px] truncate">
                        {entry.notes || '—'}
                      </TableCell>
                      {editable && onSaveEntries && (
                        <TableCell className="py-2.5 px-3 text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6 text-muted-foreground hover:text-primary dark:hover:text-orchid"
                              onClick={() => handleStartEdit(entry)}
                              title={`Edit ${formatMonthKeyLabel(entry.month)}`}
                            >
                              <Edit className="h-3 w-3" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6 text-destructive hover:text-destructive hover:bg-destructive/10"
                              onClick={() => handleRemoveMonth(entry.month)}
                              title={`Remove ${formatMonthKeyLabel(entry.month)}`}
                            >
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          </div>
                        </TableCell>
                      )}
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
