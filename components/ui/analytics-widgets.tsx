'use client'

import * as React from 'react'
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip
} from 'recharts'
import { ChartContainer } from './chart-container'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './table'
import { Progress } from './progress'
import { Badge } from './badge'
import { Card, CardHeader, CardTitle, CardDescription } from './card'
import { formatCurrency, getInitials } from '@/lib/utils'

const exportToCSV = (filename: string, headers: string[], rows: any[][]) => {
  const content = [
    headers.join(','),
    ...rows.map((r) => r.map((val) => `"${String(val).replace(/"/g, '""')}"`).join(',')),
  ].join('\n')

  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.setAttribute('href', url)
  link.setAttribute('download', `${filename}.csv`)
  link.style.visibility = 'hidden'
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
}

const TOOLTIP_STYLE = {
  borderRadius: 8,
  border: '1px solid hsl(var(--border))',
  background: 'hsl(var(--popover))',
  color: 'hsl(var(--popover-foreground))',
  fontSize: 11,
}

// 1. Revenue vs Target Area Chart
export function RevenueChart({ data, loading = false }: { data: { month: string; revenue: number; target: number }[]; loading?: boolean }) {
  return (
    <ChartContainer
      title="Revenue Performance"
      description="Monthly realized revenue against performance targets"
      loading={loading}
      isEmpty={!data || data.length === 0}
      onExport={() =>
        exportToCSV(
          'revenue_vs_target',
          ['Month', 'Revenue (₹)', 'Target (₹)'],
          data.map((d) => [d.month, d.revenue, d.target])
        )
      }
    >
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data}>
          <defs>
            <linearGradient id="plumRevGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#C843B8" stopOpacity={0.28} />
              <stop offset="95%" stopColor="#C843B8" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" className="stroke-border/60" />
          <XAxis dataKey="month" tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} />
          <YAxis tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`} />
          <Tooltip formatter={(v: number) => formatCurrency(v)} contentStyle={TOOLTIP_STYLE} />
          <Area type="monotone" name="Target" dataKey="target" stroke="#94A3B8" strokeDasharray="4 4" strokeWidth={1.5} fill="none" />
          <Area type="monotone" name="Revenue" dataKey="revenue" stroke="#C843B8" strokeWidth={2.25} fill="url(#plumRevGrad)" />
        </AreaChart>
      </ResponsiveContainer>
    </ChartContainer>
  )
}

// 2. Lead Conversion Bar Chart
export function LeadConversionChart({ data, loading = false }: { data: { status: string; count: number }[]; loading?: boolean }) {
  return (
    <ChartContainer
      title="Lead Stage Distribution"
      description="Sales opportunities across CRM pipeline stages"
      loading={loading}
      isEmpty={!data || data.length === 0}
      onExport={() =>
        exportToCSV(
          'lead_pipeline_conversion',
          ['Status', 'Count'],
          data.map((d) => [d.status, d.count])
        )
      }
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ left: 4, right: 16 }}>
          <CartesianGrid strokeDasharray="3 3" className="stroke-border/60" horizontal={false} />
          <XAxis type="number" allowDecimals={false} tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} />
          <YAxis dataKey="status" type="category" tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} width={86} />
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <Bar dataKey="count" name="Opportunities" radius={[0, 6, 6, 0]}>
            {data.map((entry, index) => (
              <Cell
                key={`cell-${index}`}
                fill={entry.status === 'Won' ? '#9FE000' : entry.status === 'Lost' ? '#E03E36' : '#6B338A'}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartContainer>
  )
}

// 3. Project Progress Status Chart
export function ProjectProgressChart({ data, loading = false }: { data: { name: string; budget: number; spent: number }[]; loading?: boolean }) {
  return (
    <ChartContainer
      title="Project Budget Allocation"
      description="Allocated project budget vs logged spent balances"
      loading={loading}
      isEmpty={!data || data.length === 0}
      onExport={() =>
        exportToCSV(
          'project_budget_spent',
          ['Project Name', 'Total Budget (₹)', 'Amount Spent (₹)'],
          data.map((d) => [d.name, d.budget, d.spent])
        )
      }
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data}>
          <CartesianGrid strokeDasharray="3 3" className="stroke-border/60" />
          <XAxis dataKey="name" tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} />
          <YAxis tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`} />
          <Tooltip formatter={(v: number) => formatCurrency(v)} contentStyle={TOOLTIP_STYLE} />
          <Bar dataKey="budget" name="Total Budget" fill="#6B338A" radius={[5, 5, 0, 0]} />
          <Bar dataKey="spent" name="Spent Amount" fill="#C843B8" radius={[5, 5, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </ChartContainer>
  )
}

// 4. Invoice Status Pie Chart
export function InvoiceStatusChart({ data, loading = false }: { data: { name: string; value: number }[]; loading?: boolean }) {
  const PIE_COLORS: Record<string, string> = {
    Paid: '#9FE000',
    Overdue: '#E03E36',
    'Sent / Unpaid': '#C843B8',
    Draft: '#4A4352',
  }

  return (
    <ChartContainer
      title="Invoice Receivables"
      description="Outstanding and settled invoice value by status"
      loading={loading}
      isEmpty={!data || data.length === 0}
      onExport={() =>
        exportToCSV(
          'invoice_status_distribution',
          ['Invoice Status', 'Value Amount (₹)'],
          data.map((d) => [d.name, d.value])
        )
      }
    >
      <div className="flex flex-col sm:flex-row items-center justify-around w-full gap-4">
        <div className="w-[150px] h-[150px] shrink-0">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={data} cx="50%" cy="50%" innerRadius={44} outerRadius={64} paddingAngle={3} dataKey="value" strokeWidth={0}>
                {data.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={PIE_COLORS[entry.name] || '#6B338A'} />
                ))}
              </Pie>
              <Tooltip formatter={(v: number) => formatCurrency(v)} contentStyle={TOOLTIP_STYLE} />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <div className="space-y-2 text-xs w-full max-w-[175px]">
          {data.map((d, i) => (
            <div key={i} className="flex items-center justify-between gap-2 border-b border-border/50 pb-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="h-2.5 w-2.5 rounded-[3px] shrink-0" style={{ backgroundColor: PIE_COLORS[d.name] || '#6B338A' }} />
                <span className="truncate text-muted-foreground font-medium text-[11px]">{d.name}</span>
              </div>
              <span className="font-semibold text-foreground text-[11px] tabular-nums-lining">{formatCurrency(d.value)}</span>
            </div>
          ))}
        </div>
      </div>
    </ChartContainer>
  )
}

// 5. Meeting Analytics Line Chart
export function MeetingAnalyticsChart({ data, loading = false }: { data: { date: string; count: number }[]; loading?: boolean }) {
  return (
    <ChartContainer
      title="Meeting Frequency"
      description="Calendar meetings booked across the last 7 days"
      loading={loading}
      isEmpty={!data || data.length === 0}
      onExport={() =>
        exportToCSV(
          'meeting_trends',
          ['Date', 'Meetings Scheduled'],
          data.map((d) => [d.date, d.count])
        )
      }
    >
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data}>
          <CartesianGrid strokeDasharray="3 3" className="stroke-border/60" />
          <XAxis dataKey="date" tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} />
          <YAxis tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} allowDecimals={false} />
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <Line type="monotone" dataKey="count" name="Meetings" stroke="#C843B8" strokeWidth={2.5} activeDot={{ r: 5 }} />
        </LineChart>
      </ResponsiveContainer>
    </ChartContainer>
  )
}

// 6. Task Completion Area Chart
export function TaskCompletionChart({ data, loading = false }: { data: { date: string; completed: number; created: number }[]; loading?: boolean }) {
  return (
    <ChartContainer
      title="Task Velocity"
      description="Created vs completed workflow tasks over time"
      loading={loading}
      isEmpty={!data || data.length === 0}
      onExport={() =>
        exportToCSV(
          'task_completion_rates',
          ['Date', 'Created Tasks', 'Completed Tasks'],
          data.map((d) => [d.date, d.created, d.completed])
        )
      }
    >
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data}>
          <defs>
            <linearGradient id="taskLimeGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#9FE000" stopOpacity={0.28} />
              <stop offset="95%" stopColor="#9FE000" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" className="stroke-border/60" />
          <XAxis dataKey="date" tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} />
          <YAxis tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} allowDecimals={false} />
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <Area type="monotone" name="Created" dataKey="created" stroke="#C843B8" strokeWidth={1.75} fill="none" />
          <Area type="monotone" name="Completed" dataKey="completed" stroke="#75B800" strokeWidth={2} fill="url(#taskLimeGrad)" />
        </AreaChart>
      </ResponsiveContainer>
    </ChartContainer>
  )
}

// 7. Support Ticket Analytics Bar Chart
export function SupportTicketAnalytics({ data, loading = false }: { data: { category: string; open: number; resolved: number }[]; loading?: boolean }) {
  return (
    <ChartContainer
      title="Support Backlog"
      description="Client requests grouped by resolution state"
      loading={loading}
      isEmpty={!data || data.length === 0}
      onExport={() =>
        exportToCSV(
          'support_ticket_analytics',
          ['Category / Client', 'Open Tickets', 'Resolved Tickets'],
          data.map((d) => [d.category, d.open, d.resolved])
        )
      }
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data}>
          <CartesianGrid strokeDasharray="3 3" className="stroke-border/60" />
          <XAxis dataKey="category" tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} />
          <YAxis tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} allowDecimals={false} />
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <Bar dataKey="open" name="Active / Open" fill="#E03E36" radius={[5, 5, 0, 0]} />
          <Bar dataKey="resolved" name="Resolved" fill="#9FE000" radius={[5, 5, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </ChartContainer>
  )
}

// 8. Revenue Forecast Chart
export function RevenueForecastChart({ data, loading = false }: { data: { month: string; actual: number; forecast: number }[]; loading?: boolean }) {
  return (
    <ChartContainer
      title="Revenue Forecast"
      description="Monthly realized revenue alongside predictive trend line"
      loading={loading}
      isEmpty={!data || data.length === 0}
      onExport={() =>
        exportToCSV(
          'revenue_forecast',
          ['Month', 'Actual Revenue (₹)', 'Forecast Revenue (₹)'],
          data.map((d) => [d.month, d.actual || '', d.forecast])
        )
      }
    >
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="plumForecastGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#C843B8" stopOpacity={0.28} />
              <stop offset="95%" stopColor="#C843B8" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" className="stroke-border/60" />
          <XAxis dataKey="month" tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} />
          <YAxis tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`} />
          <Tooltip formatter={(v: number) => formatCurrency(v)} contentStyle={TOOLTIP_STYLE} />
          <Area type="monotone" name="Actual Revenue" dataKey="actual" stroke="#9FE000" strokeWidth={2.5} fill="none" />
          <Area type="monotone" name="Forecast Model" dataKey="forecast" stroke="#C843B8" strokeWidth={1.75} strokeDasharray="4 4" fill="url(#plumForecastGrad)" />
        </AreaChart>
      </ResponsiveContainer>
    </ChartContainer>
  )
}

// 9. Cash Flow Chart
export function CashFlowChart({ data, loading = false }: { data: { month: string; inflow: number; outflow: number }[]; loading?: boolean }) {
  return (
    <ChartContainer
      title="Cash Flow Summary"
      description="Monthly realized inflows vs projected operational outflow"
      loading={loading}
      isEmpty={!data || data.length === 0}
      onExport={() =>
        exportToCSV(
          'cash_flow_summary',
          ['Month', 'Cash Inflow (₹)', 'Cash Outflow (₹)'],
          data.map((d) => [d.month, d.inflow, d.outflow])
        )
      }
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" className="stroke-border/60" />
          <XAxis dataKey="month" tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} />
          <YAxis tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`} />
          <Tooltip formatter={(v: number) => formatCurrency(v)} contentStyle={TOOLTIP_STYLE} />
          <Bar dataKey="inflow" name="Cash Inflow" fill="#6B338A" radius={[5, 5, 0, 0]} />
          <Bar dataKey="outflow" name="Est. Outflow" fill="#C843B8" radius={[5, 5, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </ChartContainer>
  )
}

// 10. Sales Funnel Chart
export function SalesFunnelChart({ data, loading = false }: { data: { stage: string; count: number; value: number }[]; loading?: boolean }) {
  const funnelColors = ['#4A4352', '#6B338A', '#C843B8', '#9FE000']
  const totalLeads = data.reduce((acc, s) => acc + (s.count || 0), 0)

  return (
    <ChartContainer
      title="Sales Funnel Pipeline"
      description="Distribution of prospects across lifecycle stages"
      loading={loading}
      isEmpty={!data || totalLeads === 0}
      emptyMessage="No pipeline leads recorded across stages yet."
      onExport={() =>
        exportToCSV(
          'sales_funnel_stages',
          ['Stage', 'Leads Count', 'Potential Value (₹)'],
          data.map((d) => [d.stage, d.count, d.value])
        )
      }
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, left: 4, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" className="stroke-border/60" horizontal={false} />
          <XAxis type="number" allowDecimals={false} tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} />
          <YAxis dataKey="stage" type="category" tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} width={104} />
          <Tooltip
            formatter={(v: any, name: string) => (name === 'value' ? formatCurrency(v) : `${v} account(s)`)}
            contentStyle={TOOLTIP_STYLE}
          />
          <Bar dataKey="count" name="Accounts" radius={[0, 6, 6, 0]}>
            {data.map((_, i) => (
              <Cell key={i} fill={funnelColors[i % funnelColors.length]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartContainer>
  )
}

// 11. Top Clients & Services
export function TopClientsServices({
  clients,
  services,
  loading = false,
}: {
  clients: { name: string; revenue: number }[]
  services: { name: string; salesCount: number; revenue: number }[]
  loading?: boolean
}) {
  const validClients = clients.filter((c) => c.name !== 'No Data' && c.revenue > 0)
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
      <ChartContainer
        title="Top Clients by Revenue"
        description="Key accounts driving the highest paid billing volume"
        loading={loading}
        isEmpty={validClients.length === 0}
        emptyMessage="No settled client invoice revenue recorded yet."
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={validClients} layout="vertical" margin={{ left: 4, right: 16 }}>
            <CartesianGrid strokeDasharray="3 3" className="stroke-border/60" horizontal={false} />
            <XAxis type="number" tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`} />
            <YAxis dataKey="name" type="category" tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} width={110} />
            <Tooltip formatter={(v: number) => formatCurrency(v)} contentStyle={TOOLTIP_STYLE} />
            <Bar dataKey="revenue" name="Paid Revenue" fill="#9FE000" radius={[0, 6, 6, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </ChartContainer>

      <ChartContainer
        title="Top Performing Services"
        description="Most active services and packages across proposals & billing"
        loading={loading}
        isEmpty={services.length === 0}
        emptyMessage="No service catalog items billed or quoted yet."
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={services} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" className="stroke-border/60" />
            <XAxis dataKey="name" tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} />
            <YAxis tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`} />
            <Tooltip formatter={(v: number) => formatCurrency(v)} contentStyle={TOOLTIP_STYLE} />
            <Bar dataKey="revenue" name="Volume" fill="#C843B8" radius={[5, 5, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </ChartContainer>
    </div>
  )
}

// 12. Project Profitability Matrix (Clean Card — Zero Resizable/Overflow Clipping)
export function ProjectProfitabilityTable({
  projects,
}: {
  projects: { name: string; budget: number; spent: number; profit: number }[]
}) {
  return (
    <Card className="w-full h-full border-border bg-card shadow-none rounded-xl overflow-hidden flex flex-col">
      <CardHeader className="px-5 py-3.5 border-b border-border/70">
        <CardTitle className="text-[14px] font-semibold tracking-[-0.01em] text-foreground">
          Project Profitability Matrix
        </CardTitle>
        <CardDescription className="text-[11px]">
          Allocated budget vs utilized expenditure per project
        </CardDescription>
      </CardHeader>
      <div className="overflow-x-auto flex-1">
        <Table className="text-xs">
          <TableHeader>
            <TableRow className="border-b border-border/70 hover:bg-transparent">
              <TableHead className="pl-5">Project</TableHead>
              <TableHead className="text-right">Budget</TableHead>
              <TableHead className="text-right">Spent</TableHead>
              <TableHead className="pr-5 text-right">Margin</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {projects.length === 0 ? (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={4} className="text-center py-8 text-xs text-muted-foreground">
                  No active project budgets configured yet.
                </TableCell>
              </TableRow>
            ) : (
              projects.map((p, idx) => {
                const margin = p.budget > 0 ? ((p.profit / p.budget) * 100).toFixed(0) : '0'
                const isProfit = p.profit >= 0
                return (
                  <TableRow key={idx}>
                    <TableCell className="pl-5 font-semibold text-foreground">{p.name}</TableCell>
                    <TableCell className="text-right text-muted-foreground tabular-nums-lining">
                      {formatCurrency(p.budget)}
                    </TableCell>
                    <TableCell className="text-right text-muted-foreground tabular-nums-lining">
                      {formatCurrency(p.spent)}
                    </TableCell>
                    <TableCell className="pr-5 text-right">
                      <Badge
                        variant="outline"
                        className={
                          isProfit
                            ? 'text-[10.5px] bg-lime-brand/15 text-lime-text border-lime-brand/30 tabular-nums-lining'
                            : 'text-[10.5px] bg-destructive/10 text-destructive border-destructive/25 tabular-nums-lining'
                        }
                      >
                        {margin}%
                      </Badge>
                    </TableCell>
                  </TableRow>
                )
              })
            )}
          </TableBody>
        </Table>
      </div>
    </Card>
  )
}

// 13. Employee Utilization List (Clean Card — Zero Resizable/Overflow Clipping)
export function EmployeeUtilizationList({
  utilization,
}: {
  utilization: { name: string; role: string; capacity: number; completedTasks: number; totalTasks: number }[]
}) {
  return (
    <Card className="w-full h-full border-border bg-card shadow-none rounded-xl overflow-hidden flex flex-col">
      <CardHeader className="px-5 py-3.5 border-b border-border/70">
        <CardTitle className="text-[14px] font-semibold tracking-[-0.01em] text-foreground">
          Team Utilization & Bandwidth
        </CardTitle>
        <CardDescription className="text-[11px]">
          Roster capacity and active task allocation
        </CardDescription>
      </CardHeader>
      <div className="overflow-x-auto flex-1">
        <Table className="text-xs">
          <TableHeader>
            <TableRow className="border-b border-border/70 hover:bg-transparent">
              <TableHead className="pl-5">Team Member</TableHead>
              <TableHead>Role</TableHead>
              <TableHead className="text-center">Tasks</TableHead>
              <TableHead className="pr-5 text-right">Capacity</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {utilization.length === 0 ? (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={4} className="text-center py-8 text-xs text-muted-foreground">
                  No team utilization records available.
                </TableCell>
              </TableRow>
            ) : (
              utilization.map((e, idx) => (
                <TableRow key={idx}>
                  <TableCell className="pl-5">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="h-6 w-6 rounded-full bg-orchid-soft text-primary text-[10px] font-semibold flex items-center justify-center shrink-0">
                        {getInitials(e.name)}
                      </span>
                      <span className="font-semibold text-foreground truncate">{e.name}</span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary" className="text-[10px] font-medium border-0">
                      {e.role}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-center text-muted-foreground tabular-nums-lining">
                    {Math.max(0, e.totalTasks - e.completedTasks)} open
                  </TableCell>
                  <TableCell className="pr-5 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <span className="font-semibold text-foreground tabular-nums-lining">{e.capacity}%</span>
                      <Progress value={e.capacity} className="w-14 h-1.5" />
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </Card>
  )
}
