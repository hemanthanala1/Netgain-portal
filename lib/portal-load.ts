export const PORTAL_LOAD_TIMEOUT_MS = 10_000

/** Bound the entire read, including session lookup and response parsing. */
export async function withPortalLoadDeadline<T>(
  read: (signal: AbortSignal) => PromiseLike<T>,
  timeoutMs = PORTAL_LOAD_TIMEOUT_MS,
): Promise<T> {
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error('This is taking longer than expected. Please try again.'))
      controller.abort()
    }, timeoutMs)
  })
  try {
    return await Promise.race([read(controller.signal), deadline])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}
