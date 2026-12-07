"use client"
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'
const tabs = [['vault', 'All documents'], ['quotations', 'Quotations'], ['invoices', 'Invoices'], ['sow', 'Scope of Work'], ['agreements', 'Agreements']]
export default function DocumentsLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  return <><nav aria-label="Document types" className="flex flex-wrap gap-2 px-6 pt-4">{tabs.map(([path, label]) => <Link key={path} href={`/documents/${path}`} aria-current={pathname === `/documents/${path}` ? 'page' : undefined} className={cn('rounded-lg px-3 py-2 text-sm', pathname === `/documents/${path}` ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground')}>{label}</Link>)}</nav>{children}</>
}
