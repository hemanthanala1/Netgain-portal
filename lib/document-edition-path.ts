import { createHash } from 'node:crypto'
import { EDITION_TYPES, isEditionId } from './document-edition'
export function editionObjectPath(type:string,recordId:string,editionId:string) {
  if (!Object.hasOwn(EDITION_TYPES,type) || !recordId || !isEditionId(editionId)) throw new Error('Invalid PDF edition path')
  const owner=createHash('sha256').update(JSON.stringify([type,recordId])).digest('hex')
  return `${type.toLowerCase()}/${owner}/${editionId}.pdf`
}
