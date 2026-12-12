export function requireSavedRow<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message)
  if (result.data === null || result.data === undefined) throw new Error('No change was saved. Refresh and try again.')
  return result.data
}
