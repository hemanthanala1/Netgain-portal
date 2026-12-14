"use client"
import Link from 'next/link'
import { usePathname } from 'next/navigation'
const tabs = [['vault', 'All documents'], ['quotations', 'Quotations'], ['invoices', 'Invoices'], ['sow', 'Scope of Work'], ['agreements', 'Agreements']]
export default function DocumentsLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  return (
    <>
      <nav aria-label="Document types" className="segments mb-5">
        {tabs.map(([path, label]) => (
          <Link key={path} href={`/documents/${path}`} aria-current={pathname === `/documents/${path}` ? 'page' : undefined} className="segment">
            {label}
          </Link>
        ))}
      </nav>
      {children}
    </>
  )
}
