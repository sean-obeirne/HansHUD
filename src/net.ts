export const USER_AGENT = 'HansHUD/0.1 (Even G2 HUD)'
const IN_BROWSER = typeof window !== 'undefined'

export class HttpError extends Error {
  status: number
  constructor(status: number, url: string) {
    super(`HTTP ${status} ${new URL(url).host}`)
    this.status = status
  }
}

export interface FetchOpts {
  method?: 'GET' | 'POST'
  signal?: AbortSignal
  timeoutMs?: number
}

/**
 * JSON fetch with a hard deadline (covers a stalled body read too) and the
 * HansHUD UA. Browsers won't let pages set User-Agent, so the WebView sends
 * X-User-Agent instead (WOM and the Wiki both allow it in CORS preflight).
 */
export async function fetchJson<T = unknown>(url: string, { method = 'GET', signal, timeoutMs = 10_000 }: FetchOpts = {}): Promise<T> {
  const ctrl = new AbortController()
  const abort = () => ctrl.abort()
  const timer = setTimeout(abort, timeoutMs)
  if (signal?.aborted) ctrl.abort()
  signal?.addEventListener('abort', abort)
  try {
    const res = await fetch(url, {
      method,
      signal: ctrl.signal,
      headers: IN_BROWSER ? { 'X-User-Agent': USER_AGENT } : { 'User-Agent': USER_AGENT },
    })
    if (!res.ok) throw new HttpError(res.status, url)
    return (await res.json()) as T
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
  }
}

export const isNotFound = (err: unknown) => err instanceof HttpError && err.status === 404
