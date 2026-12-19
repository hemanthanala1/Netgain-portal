import { Fragment } from 'react'

// Render a small markdown subset as React text/nodes. HTML, external images,
// links, and scripts from model output are never interpreted.
function inline(text: string) {
  return text.split(/(`[^\n`]+`|\*\*[^*\n]+\*\*)/g).map((part, index) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return <code key={index} className="break-all rounded bg-muted px-1.5 py-0.5 text-xs">{part.slice(1, -1)}</code>
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={index} className="font-semibold">{part.slice(2, -2)}</strong>
    }
    return <Fragment key={index}>{part}</Fragment>
  })
}

const splitCells = (line: string) => line.trim().replace(/^\||\|$/g, '').split('|').map(cell => cell.trim())
const tableRule = (line: string) => line.includes('|') && splitCells(line).every(cell => /^:?-{3,}:?$/.test(cell))
const listItem = /^\s*(?:([-+*])|(\d+)\.)\s+(.*)$/

export function MessageBody({ text, streaming }: { text: string; streaming?: boolean }) {
  if (streaming) return <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{text}</p>
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const blocks = []
  let at = 0
  while (at < lines.length) {
    const line = lines[at]
    const id = at++
    if (!line.trim()) continue
    if (line.trimStart().startsWith('```')) {
      const code: string[] = []
      while (at < lines.length && !lines[at].trimStart().startsWith('```')) code.push(lines[at++])
      if (at < lines.length) at++
      blocks.push(<pre key={id} tabIndex={0} aria-label="Code block" className="max-w-full overflow-x-auto rounded-xl border bg-muted/60 p-3 text-xs"><code>{code.join('\n')}</code></pre>)
      continue
    }
    if (line.includes('|') && at < lines.length && tableRule(lines[at])) {
      const headers = splitCells(line)
      const rows: string[][] = []
      at++
      while (at < lines.length && lines[at].includes('|')) rows.push(splitCells(lines[at++]))
      blocks.push(<div key={id} className="max-w-full overflow-x-auto rounded-xl border" tabIndex={0} aria-label="Scrollable table">
        <table className="w-full text-left text-sm">
          <thead className="bg-muted/70"><tr>{headers.map((header, i) => <th scope="col" key={i} className="px-3 py-2 font-semibold">{inline(header)}</th>)}</tr></thead>
          <tbody>{rows.map((row, i) => <tr key={i} className="border-t">{headers.map((_, j) => <td key={j} className="px-3 py-2 align-top">{inline(row[j] ?? '')}</td>)}</tr>)}</tbody>
        </table>
      </div>)
      continue
    }
    const heading = line.match(/^#{1,6}\s+(.*)$/)
    if (heading) {
      blocks.push(<h3 key={id} className="font-semibold tracking-tight">{inline(heading[1])}</h3>)
      continue
    }
    const list = line.match(listItem)
    if (list) {
      const ordered = Boolean(list[2])
      const items = [list[3]]
      while (at < lines.length) {
        const next = lines[at].match(listItem)
        if (!next || Boolean(next[2]) !== ordered) break
        items.push(next[3]); at++
      }
      const List = ordered ? 'ol' : 'ul'
      blocks.push(<List key={id} className={ordered ? 'list-decimal space-y-1 pl-5' : 'list-disc space-y-1 pl-5'}>
        {items.map((item, i) => <li key={i}>{inline(item)}</li>)}
      </List>)
      continue
    }
    const paragraph = [line]
    while (at < lines.length && lines[at].trim()
      && !/^\s*(?:```|#{1,6}\s)/.test(lines[at]) && !listItem.test(lines[at])
      && !(lines[at].includes('|') && at + 1 < lines.length && tableRule(lines[at + 1]))) paragraph.push(lines[at++])
    blocks.push(<p key={id} className="whitespace-pre-wrap [overflow-wrap:anywhere]">{inline(paragraph.join('\n'))}</p>)
  }
  return <div className="min-w-0 space-y-2.5">{blocks}</div>
}
