'use client'

import * as React from 'react'
import { ChevronRight, MoreHorizontal } from '@/components/ui/icons'
import { cn } from '@/lib/utils'
import { Card, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

export interface BreakdownSubRow {
  id: string
  name: string
  primaryMetric?: string
  sharePct?: number
  secondaryMetric?: string
}

export interface BreakdownRowItem {
  id: string
  name: string
  subtitle?: string
  badgeColor?: string
  countBadge?: number | string
  primaryMetric: string
  sharePct: number
  secondaryMetric: string
  subRows?: BreakdownSubRow[]
  onClick?: () => void
  actions?: { label: string; onClick: () => void }[]
}

interface BreakdownTableCardProps {
  title: string
  rightSlot?: React.ReactNode
  colHeaders?: [string, string, string, string]
  rows: BreakdownRowItem[]
  totalRow?: {
    label?: string
    primaryMetric: string
    sharePct?: string
    secondaryMetric: string
  }
  emptyMessage?: string
  className?: string
  fitViewport?: boolean
}

export function BreakdownTableCard({
  title,
  rightSlot,
  colHeaders = ['Item', 'Volume', 'Share', 'Amount'],
  rows,
  totalRow,
  emptyMessage = 'No records available for the selected filters.',
  className,
  fitViewport = false,
}: BreakdownTableCardProps) {
  const [expanded, setExpanded] = React.useState<Record<string, boolean>>({})

  const toggleExpand = (id: string) => {
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  return (
    <Card className={cn('w-full min-w-0 max-w-full border-border bg-card shadow-none rounded-xl overflow-hidden', className)}>
      <CardHeader className="px-5 py-4 border-b border-border/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <CardTitle className="text-[14px] font-semibold tracking-[-0.01em] text-foreground">
          {title}
        </CardTitle>
        {rightSlot && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {rightSlot}
          </div>
        )}
      </CardHeader>

      <div className={cn('w-full min-w-0', fitViewport ? 'overflow-hidden' : 'overflow-x-auto')}>
        <Table className={cn('breakdown-table', fitViewport ? 'table-fixed' : undefined)}>
          <TableHeader>
            <TableRow className="hover:bg-transparent border-b border-border/70">
              <TableHead className={cn('pl-5', fitViewport ? 'w-[40%] min-w-0 whitespace-normal' : 'min-w-[240px]')}>{colHeaders[0]}</TableHead>
              <TableHead className={fitViewport ? 'w-[16%] whitespace-normal' : 'w-[120px]'}>{colHeaders[1]}</TableHead>
              <TableHead className={fitViewport ? 'w-[22%] whitespace-normal' : 'min-w-[180px]'}>{colHeaders[2]}</TableHead>
              <TableHead className={cn('text-right', fitViewport ? 'w-[19%] whitespace-normal' : 'w-[120px]')}>{colHeaders[3]}</TableHead>
              <TableHead className={cn(fitViewport ? 'w-[3%]' : 'w-10', 'pr-4')} />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={5} className="text-center py-8 text-xs text-muted-foreground">
                  {emptyMessage}
                </TableCell>
              </TableRow>
            ) : (
              rows.map((row) => {
                const isExpandable = row.subRows && row.subRows.length > 0
                const isOpen = !!expanded[row.id]
                const barColor = row.badgeColor || '#10B981'

                return (
                  <React.Fragment key={row.id}>
                    <TableRow
                      onClick={row.onClick}
                      className={cn(row.onClick && 'cursor-pointer')}
                    >
                      <TableCell className={cn('pl-4', fitViewport && 'min-w-0')}>
                        <div className="flex items-center gap-2 min-w-0">
                          {isExpandable ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={isOpen ? 'Collapse details' : 'Expand details'}
                              onClick={(e) => {
                                e.stopPropagation()
                                toggleExpand(row.id)
                              }}
                              className="h-6 w-6 text-muted-foreground hover:text-foreground shrink-0"
                            >
                              <ChevronRight
                                className={cn(
                                  'h-3.5 w-3.5 transition-transform duration-150',
                                  isOpen && 'rotate-90'
                                )}
                              />
                            </Button>
                          ) : (
                            <span className="w-6 shrink-0" />
                          )}

                          <span
                            className="h-4 w-4 rounded-[4px] shrink-0 border border-black/10"
                            style={{ backgroundColor: barColor }}
                          />

                          <span className="font-semibold text-[13px] text-foreground truncate">
                            {row.name}
                          </span>

                          {row.subtitle && (
                            <span className="text-xs text-muted-foreground truncate hidden sm:inline">
                              · {row.subtitle}
                            </span>
                          )}

                          {row.countBadge !== undefined && (
                            <Badge
                              variant="secondary"
                              className="h-5 min-w-[20px] px-1.5 rounded-full text-[10px] font-semibold bg-muted text-muted-foreground border-0 shrink-0"
                            >
                              {row.countBadge}
                            </Badge>
                          )}
                        </div>
                      </TableCell>

                      <TableCell className={cn('tabular-nums-lining text-[13px] font-medium text-foreground', fitViewport && 'whitespace-normal break-words')}>
                        {row.primaryMetric}
                      </TableCell>

                      <TableCell>
                        <div className={cn('flex items-center gap-3', fitViewport && 'min-w-0 gap-2')}>
                          <div className={cn('h-1.5 w-24 sm:w-28 rounded-full bg-muted overflow-hidden shrink-0', fitViewport && 'w-12 sm:w-14 lg:w-20')}>
                            <div
                              className="h-full rounded-full transition-all duration-300"
                              style={{
                                width: `${Math.min(100, Math.max(2, row.sharePct))}%`,
                                backgroundColor: barColor,
                              }}
                            />
                          </div>
                          <span className="text-[12px] font-medium text-foreground tabular-nums-lining">
                            {row.sharePct.toFixed(1)}%
                          </span>
                        </div>
                      </TableCell>

                      <TableCell className={cn('text-right tabular-nums-lining text-[13px] font-medium text-foreground', fitViewport && 'whitespace-normal break-words')}>
                        {row.secondaryMetric}
                      </TableCell>

                      <TableCell className="pr-4 text-right">
                        {row.actions && row.actions.length > 0 && (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                onClick={(e) => e.stopPropagation()}
                                aria-label={`Actions for ${row.name}`}
                                className="h-7 w-7 text-muted-foreground hover:text-foreground"
                              >
                                <MoreHorizontal className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              {row.actions.map((act, i) => (
                                <DropdownMenuItem
                                  key={i}
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    act.onClick()
                                  }}
                                >
                                  {act.label}
                                </DropdownMenuItem>
                              ))}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        )}
                      </TableCell>
                    </TableRow>

                    {isExpandable && isOpen && row.subRows!.map((sub) => (
                      <TableRow key={sub.id} className="bg-muted/25 hover:bg-muted/45">
                        <TableCell className="pl-14 text-xs text-muted-foreground font-medium">
                          {sub.name}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground tabular-nums-lining">
                          {sub.primaryMetric || '—'}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground tabular-nums-lining">
                          {sub.sharePct !== undefined ? `${sub.sharePct.toFixed(1)}%` : ''}
                        </TableCell>
                        <TableCell className="text-right text-xs text-muted-foreground tabular-nums-lining">
                          {sub.secondaryMetric || '—'}
                        </TableCell>
                        <TableCell />
                      </TableRow>
                    ))}
                  </React.Fragment>
                )
              })
            )}

            {totalRow && rows.length > 0 && (
              <TableRow className="bg-muted/30 hover:bg-muted/30 border-t border-border font-semibold">
                <TableCell className={cn('pl-10 text-[13px] font-semibold text-foreground', fitViewport && 'pl-4 whitespace-normal break-words')}>
                  {totalRow.label || 'Total'}
                </TableCell>
                <TableCell className={cn('text-[13px] font-semibold text-foreground tabular-nums-lining', fitViewport && 'whitespace-normal break-words')}>
                  {totalRow.primaryMetric}
                </TableCell>
                <TableCell className={cn('text-[13px] font-semibold text-foreground tabular-nums-lining', fitViewport && 'whitespace-normal break-words')}>
                  {totalRow.sharePct || '100%'}
                </TableCell>
                <TableCell className={cn('text-right text-[13px] font-semibold text-foreground tabular-nums-lining', fitViewport && 'whitespace-normal break-words')}>
                  {totalRow.secondaryMetric}
                </TableCell>
                <TableCell />
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </Card>
  )
}
