// HansHUD proxy: Jagex hiscores (no CORS) and slimmed OSRS Wiki prices.
// Pure request handling over an injected fetcher, so it is unit-testable.

import { ACCOUNT_TYPES, hiscoresUrl, type AccountType } from '../src/providers/hiscores.ts'
import { historyFromTimeseries, parse24h, parseLatest, slimMapping, WIKI, type ItemPrice } from '../src/providers/prices.ts'

export type Fetcher = (url: string) => Promise<{ status: number; body: unknown }>

export interface Reply {
  status: number
  body: unknown
  /** Seconds clients may cache. */
  maxAge?: number
}

const MIN = 60_000

class TtlCache {
  private m = new Map<string, { at: number; v: unknown }>()
  private inflight = new Map<string, Promise<unknown>>()
  private ttl: number
  private max: number
  constructor(ttlMs: number, max = 500) {
    this.ttl = ttlMs
    this.max = max
  }
  async get<T>(key: string, load: () => Promise<T>, now = Date.now()): Promise<T> {
    const hit = this.m.get(key)
    if (hit && now - hit.at < this.ttl) return hit.v as T
    const pending = this.inflight.get(key)
    if (pending) return pending as Promise<T>
    const p = load()
      .then(v => {
        if (this.m.size >= this.max) this.m.delete(this.m.keys().next().value!)
        this.m.set(key, { at: Date.now(), v })
        return v
      })
      .finally(() => this.inflight.delete(key))
    this.inflight.set(key, p)
    return p
  }
}

class UpstreamError extends Error {
  status: number
  constructor(status: number) {
    super(`upstream ${status}`)
    this.status = status
  }
}

export const validPlayer = (p: string | null): p is string => !!p && /^[A-Za-z0-9 _-]{1,12}$/.test(p)

export function parseIds(raw: string | null, max = 5): number[] | undefined {
  if (!raw) return undefined
  const ids = raw.split(',').map(Number)
  if (!ids.length || ids.length > max || !ids.every(i => Number.isInteger(i) && i > 0 && i < 1e6)) return undefined
  return [...new Set(ids)]
}

export function createProxy(fetcher: Fetcher) {
  const hiscores = new TtlCache(2 * MIN)
  const latest = new TtlCache(1 * MIN, 1)
  const day = new TtlCache(60 * MIN, 1)
  const history = new TtlCache(6 * 60 * MIN)
  const mapping = new TtlCache(24 * 60 * MIN, 1)

  const json = async (url: string) => {
    const r = await fetcher(url)
    if (r.status !== 200) throw new UpstreamError(r.status)
    return r.body
  }

  return async function handle(path: string, q: URLSearchParams): Promise<Reply> {
    try {
      switch (path) {
        case '/health':
          return { status: 200, body: { ok: true } }
        case '/hiscores': {
          const player = q.get('player')
          const type = (q.get('type') ?? 'main') as AccountType
          if (!validPlayer(player) || !ACCOUNT_TYPES.includes(type)) return { status: 400, body: { error: 'bad player or type' } }
          const body = await hiscores.get(`${player.toLowerCase()}|${type}`, () => json(hiscoresUrl(player, type)))
          return { status: 200, body, maxAge: 60 }
        }
        case '/prices': {
          const ids = parseIds(q.get('ids'))
          if (!ids) return { status: 400, body: { error: 'ids: 1-5 item ids' } }
          const [l, d] = await Promise.all([latest.get('all', () => json(`${WIKI}/latest`)), day.get('all', () => json(`${WIKI}/24h`))])
          const now = parseLatest(l, ids)
          const avg = parse24h(d, ids)
          const out: Record<number, ItemPrice> = {}
          for (const id of ids) if (now[id]) out[id] = { price: now[id], ...(avg[id] ? { avg24h: avg[id] } : {}) }
          return { status: 200, body: out, maxAge: 60 }
        }
        case '/history': {
          const ids = parseIds(q.get('id'), 1)
          if (!ids) return { status: 400, body: { error: 'id: one item id' } }
          const id = ids[0]
          const series = await history.get(String(id), () => json(`${WIKI}/timeseries?timestep=24h&id=${id}`))
          const l = await latest.get('all', () => json(`${WIKI}/latest`))
          return { status: 200, body: { now: parseLatest(l, [id])[id], ...historyFromTimeseries(series, Date.now() / 1000) }, maxAge: 3600 }
        }
        case '/mapping': {
          const body = await mapping.get('all', async () => slimMapping(await json(`${WIKI}/mapping`)))
          return { status: 200, body, maxAge: 3600 }
        }
        default:
          return { status: 404, body: { error: 'not found' } }
      }
    } catch (err) {
      if (err instanceof UpstreamError) return { status: err.status === 404 ? 404 : 502, body: { error: err.message } }
      return { status: 502, body: { error: (err as Error).message } }
    }
  }
}
