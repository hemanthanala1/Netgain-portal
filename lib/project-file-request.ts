/** Bound both session resolution and network I/O; clients which support AbortSignal can cancel as well. */
export async function requestProjectFiles<T>(
  run: (signal: AbortSignal) => Promise<T>,
  timeoutMs = 12_000,
): Promise<T> {
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error('File request timed out'))
        controller.abort()
      }, timeoutMs)
    })
    return await Promise.race([run(controller.signal), timeout])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}
