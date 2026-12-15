'use client'
import { headings, readDetails, writeDetails } from '@/lib/document-templates/details'
import type { DocumentCategory } from '@/lib/document-templates/types'
import { Textarea } from '@/components/ui/textarea'

export function DocumentDetails({category,value,onChange}:{
  category:DocumentCategory; value?:string; onChange:(value:string)=>void
}) {
  const fields = readDetails(category,value)
  const update = (key:string,text:string) => onChange(writeDetails(category,{...fields,[key]:text}))
  return <div className="space-y-3">
    <details className="rounded-lg border border-border p-3">
      <summary className="cursor-pointer text-sm font-medium">Additional details</summary>
      {headings[category].map(key=><label key={key} className="mt-3 block text-xs font-medium">
        {key}
        <Textarea className="mt-1 min-h-14" rows={2} value={fields[key] || ''} onChange={e=>update(key,e.target.value)} />
      </label>)}
    </details>
    <label className="block text-xs font-medium">
      {category==='Invoice'?'Payment terms':category==='Quotation'?'Commercial terms':'Additional terms'}
      <Textarea className="mt-1" rows={4} value={fields.Terms} onChange={e=>update('Terms',e.target.value)}/>
    </label>
  </div>
}
