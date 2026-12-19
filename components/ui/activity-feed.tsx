'use client'

import * as React from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from './input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './select'
import { Button } from './button'
import { Badge } from './badge'
import {
  Users, Receipt, Zap, FileText, Calendar, Shield,
  Settings, ArrowRight, UserCheck, Filter, Search, RotateCcw
} from '@/components/ui/icons'
import { formatDate, cn } from '@/lib/utils'
import Link from 'next/link'

interface Activity {
  id: string
  user_name: string
  action: string
  module: string
  record_id?: string
  created_at: string
}

interface ActivityFeedProps {
  activities: Activity[]
  loading?: boolean
  error?: boolean
  onRefresh?: () => void
}

export function ActivityFeed({ activities, loading = false, error = false, onRefresh }: ActivityFeedProps) {
  const [search, setSearch] = React.useState('')
  const [moduleFilter, setModuleFilter] = React.useState('all')
  const [dateFilter, setDateFilter] = React.useState('all')

  const modules = [...new Set(activities.map(activity => activity.module))].sort()
  const filteredActivities = React.useMemo(() => {
    return activities.filter((act) => {
      if (moduleFilter !== 'all' && act.module !== moduleFilter) return false

      if (search) {
        const query = search.toLowerCase()
        const matchAction = act.action?.toLowerCase().includes(query)
        const matchUser = act.user_name?.toLowerCase().includes(query)
        if (!matchAction && !matchUser) return false
      }

      if (dateFilter !== 'all') {
        const dateObj = new Date(act.created_at)
        const today = new Date()
        const oneDayMs = 24 * 60 * 60 * 1000

        if (dateFilter === 'today') {
          return today.toDateString() === dateObj.toDateString()
        } else if (dateFilter === 'yesterday') {
          const yesterday = new Date(today.getTime() - oneDayMs)
          return yesterday.toDateString() === dateObj.toDateString()
        } else if (dateFilter === 'week') {
          const sevenDaysAgo = new Date(today.getTime() - 7 * oneDayMs)
          return dateObj >= sevenDaysAgo
        }
      }

      return true
    })
  }, [activities, search, moduleFilter, dateFilter])

  const getModuleIcon = (module: string) => {
    switch (module.toLowerCase()) {
      case 'crm':
        return <Users className="h-3.5 w-3.5 text-lime-text" />
      case 'invoice':
      case 'invoices':
      case 'finance':
        return <Receipt className="h-3.5 w-3.5 text-orchid" />
      case 'projects':
      case 'project':
      case 'prd':
        return <Zap className="h-3.5 w-3.5 text-primary dark:text-orchid" />
      case 'documents':
      case 'quotations':
      case 'sows':
      case 'agreements':
      case 'marketing':
        return <FileText className="h-3.5 w-3.5 text-primary dark:text-orchid" />
      case 'meetings':
        return <Calendar className="h-3.5 w-3.5 text-orchid" />
      case 'team':
        return <UserCheck className="h-3.5 w-3.5 text-lime-text" />
      case 'settings':
        return <Settings className="h-3.5 w-3.5 text-muted-foreground" />
      default:
        return <Shield className="h-3.5 w-3.5 text-primary dark:text-orchid" />
    }
  }

  const getRecordLink = (module: string, recordId?: string) => {
    if (!recordId) return '/dashboard'
    switch (module.toLowerCase()) {
      case 'crm': return `/crm/${recordId}`
      case 'projects':
      case 'project': return `/projects`
      case 'quotations': return `/documents/quotations`
      case 'invoices':
      case 'invoice': return `/documents/invoices`
      case 'agreements': return `/documents/agreements`
      case 'sows':
      case 'sow': return `/documents/sow`
      case 'meetings': return `/meetings`
      case 'team': return `/team`
      default: return '/dashboard'
    }
  }

  const handleResetFilters = () => {
    setSearch('')
    setModuleFilter('all')
    setDateFilter('all')
  }

  return (
    <Card className="border-border bg-card shadow-none rounded-xl h-full flex flex-col justify-between overflow-hidden">
      <CardHeader className="px-5 py-3.5 border-b border-border/70 flex flex-row items-center justify-between gap-4">
        <div className="space-y-0.5 min-w-0">
          <CardTitle className="text-[14px] font-semibold tracking-[-0.01em] text-foreground flex items-center gap-2">
            System Audit Trail
            <Badge variant="secondary" className="text-[10px] font-semibold">
              {error ? 'Unavailable' : filteredActivities.length}
            </Badge>
          </CardTitle>
          <p className="text-[11px] text-muted-foreground">Latest 50 recorded system events. CRM activity and support status history are tracked separately.</p>
        </div>
        {onRefresh && (
          <Button variant="outline" size="icon" onClick={onRefresh} disabled={loading} aria-label="Refresh system audit trail" className="h-7 w-7 shadow-none shrink-0">
            <RotateCcw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
          </Button>
        )}
      </CardHeader>

      {/* Filters Bar */}
      <div className="px-4 py-2.5 border-b border-border/70 grid grid-cols-1 sm:grid-cols-3 gap-2 bg-muted/35">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            className="pl-8 h-8 text-xs bg-card border-border shadow-none"
            placeholder="Search user or action..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Select value={moduleFilter} onValueChange={setModuleFilter}>
          <SelectTrigger className="h-8 text-xs bg-card border-border shadow-none">
            <SelectValue placeholder="All Modules" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all" className="text-xs">All Modules</SelectItem>
            {modules.map(module => <SelectItem key={module} value={module} className="text-xs capitalize">{module.replaceAll('_', ' ')}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={dateFilter} onValueChange={setDateFilter}>
          <SelectTrigger className="h-8 text-xs bg-card border-border shadow-none">
            <SelectValue placeholder="Any date (loaded events)" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all" className="text-xs">Any date (loaded events)</SelectItem>
            <SelectItem value="today" className="text-xs">Today</SelectItem>
            <SelectItem value="yesterday" className="text-xs">Yesterday</SelectItem>
            <SelectItem value="week" className="text-xs">Last 7 Days</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <CardContent className="p-4 flex-1 overflow-y-auto max-h-[380px]">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-16">
            <RotateCcw className="h-5 w-5 animate-spin text-primary" />
            <span className="mt-2 text-xs text-muted-foreground">Loading audit logs...</span>
          </div>
        ) : error ? (
          <div className="flex flex-col items-center py-14 text-center text-muted-foreground">
            <p className="text-xs font-semibold">System audit events couldn’t be loaded.</p>
            {onRefresh && <Button variant="link" onClick={onRefresh}>Try again</Button>}
          </div>
        ) : filteredActivities.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 text-center text-muted-foreground">
            <Filter className="h-7 w-7 text-muted-foreground/30 mb-2" />
            <p className="text-xs font-semibold">{activities.length === 0 ? 'No system events recorded' : 'No system events match your filters'}</p>
            <Button variant="link" onClick={handleResetFilters} className="text-primary dark:text-orchid text-xs h-auto p-0 mt-1">
              Reset filters
            </Button>
          </div>
        ) : (
          <div className="divide-y divide-border/60">
            {filteredActivities.map((act) => {
              const link = getRecordLink(act.module, act.record_id)
              return (
                <div key={act.id} className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-3 group">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="h-7 w-7 rounded-lg bg-muted/60 border border-border flex items-center justify-center shrink-0 mt-0.5">
                      {getModuleIcon(act.module)}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-semibold text-foreground truncate max-w-[200px]">
                          {act.user_name}
                        </span>
                        <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4 capitalize border-0">
                          {act.module}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground leading-snug mt-0.5">{act.action}</p>
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span className="text-[10.5px] text-muted-foreground tabular-nums-lining">
                      {formatDate(act.created_at)}
                    </span>
                    {act.record_id && (
                      <Link
                        href={link}
                        className="inline-flex items-center gap-0.5 text-[10.5px] font-semibold text-primary dark:text-orchid opacity-75 group-hover:opacity-100 hover:underline"
                      >
                        View <ArrowRight className="h-2.5 w-2.5" />
                      </Link>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
