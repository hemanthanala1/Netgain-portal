import { Illustration, type Artwork } from './illustration'
import Link from 'next/link'
import { ArrowUpRight } from '@/components/ui/icons'

type TileProps = {
  kind: Artwork
  title: string
  detail: string
  count?: number
} & ({ href: string; onClick?: never } | { onClick: () => void; href?: never })

export function ActionTile({ kind, title, detail, count, href, onClick }: TileProps) {
  const className = 'action-tile focus-ring group flex min-w-0 flex-col rounded-[18px] border border-foreground/5 bg-card p-3.5 text-left hover:border-orchid/40 sm:p-4'
  const content = <>
    <span className="mb-3 flex w-full items-center justify-between gap-1">
      <Illustration kind={kind} />
      {count == null ? <ArrowUpRight size={16} className="text-muted-foreground group-hover:text-orchid" /> :
        <span className="text-lg font-semibold tabular-nums">{count}</span>}
    </span>
    <span className="text-[15px] font-semibold leading-tight tracking-tight">{title}</span>
    <span className="mt-1 text-[13px] leading-snug text-muted-foreground [overflow-wrap:anywhere]">{detail}</span>
  </>
  return href ? <Link href={href} className={className}>{content}</Link> :
    <button type="button" className={className} onClick={onClick}>{content}</button>
}