"use client"
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'
const tabs = [['vault', 'All documents'], ['quotations', 'Quotations'], ['invoices', 'Invoices'], ['sow', 'Scope of Work'], ['agreements', 'Agreements']]
export default function DocumentsLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  return <><nav aria-label="Document types" className="mb-6 flex flex-wrap items-center gap-2 border-b border-border pb-4">{tabs.map(([path, label]) => <Link key={path} href={`/documents/${path}`} aria-current={pathname === `/documents/${path}` ? 'page' : undefined} className={cn('inline-flex min-h-9 items-center justify-center rounded-lg px-3 py-2 text-sm font-medium transition-colors', pathname === `/documents/${path}` ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground')}>{label}</Link>)}</nav>{children}</>
}
