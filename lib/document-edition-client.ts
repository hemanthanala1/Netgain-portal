import {fetchStaffPdf} from './staff-pdf-fetch'
import {isEditionId,type DocumentEdition} from './document-edition'

export async function publishDocumentEdition(type:string,id:string) {
  const result=await fetchStaffPdf('/api/document-editions',{ method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({type,id}) })
  const data=await result.json().catch(()=>null)
  if(!result.ok||!data?.updates)throw new Error(data?.error||'Could not publish the saved PDF.')
  return data.updates
}

export async function downloadDocumentEdition(type:string,id:string,ref:string,edition:DocumentEdition) {
  if(!isEditionId(edition.id)) throw new Error('This historical PDF was not saved.')
  const qs=new URLSearchParams({type,id,edition:edition.id,download:'1'})
  const response=await fetchStaffPdf('/api/document-pdf?'+qs,{cache:'no-store'})
  if(!response.ok)throw new Error((await response.json().catch(()=>null))?.error||'Could not download the saved PDF.')
  const url=URL.createObjectURL(await response.blob())
  const a=document.createElement('a')
  a.href=url
  a.download=`${ref.replace(/[^a-zA-Z0-9_-]/g,'_')}-v${edition.version}.pdf`
  a.click()
  window.setTimeout(()=>URL.revokeObjectURL(url),1000)
}
