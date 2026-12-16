import { fetchJson } from '../net.ts'

export const WIKI = 'https://prices.runescape.wiki/api/v1/osrs'
const DAY_S = 86_400

export interface ItemPrice {
  /** Mid of the latest instant-buy and instant-sell, or whichever exists. */
  price: number
  /** Mid of the 24h average high/low; undefined with no 24h volume. */
  avg24h?: number
}

export interface PriceHistory {
  now?: number
  d7?: number
  d30?: number
  d182?: number
}

export interface MappingItem {
  id: number
  name: string
}

/** Mid of two optional prices. */
export function mid(high?: number | null, low?: number | null): number | undefined {
  const h = high ?? undefined
  const l = low ?? undefined
  if (h && l) return (h + l) / 2
  return h || l || undefined
}

export function parseLatest(raw: any, ids: number[]): Record<number, number> {
  const out: Record<number, number> = {}
  for (const id of ids) {
    const p = mid(raw?.data?.[id]?.high, raw?.data?.[id]?.low)
    if (p) out[id] = p
  }
  return out
}

export function parse24h(raw: any, ids: number[]): Record<number, number> {
  const out: Record<number, number> = {}
  for (const id of ids) {
    const e = raw?.data?.[id]
    const p = mid(e?.highPriceVolume ? e.avgHighPrice : undefined, e?.lowPriceVolume ? e.avgLowPrice : undefined)
    if (p) out[id] = p
  }
  return out
}

interface Point {
  timestamp: number
  avgHighPrice: number | null
  avgLowPrice: number | null
}

/**
 * Daily mids N days before `nowSec` from `/timeseries?timestep=24h`. A day
 * with no trades falls back to the nearest earlier day within 3 days.
 */
export function historyFromTimeseries(raw: any, nowSec: number): PriceHistory {
  const pts: Point[] = Array.isArray(raw?.data) ? raw.data : []
  const at = (days: number) => {
    const target = nowSec - days * DAY_S
    for (let i = pts.length - 1; i >= 0; i--) {
      const t = pts[i].timestamp
      if (t > target) continue
      if (t < target - 3 * DAY_S) return undefined
      const p = mid(pts[i].avgHighPrice, pts[i].avgLowPrice)
      if (p) return p
    }
    return undefined
  }
  return { d7: at(7), d30: at(30), d182: at(182) }
}

export function slimMapping(raw: any): MappingItem[] {
  if (!Array.isArray(raw)) throw new Error('mapping: unexpected shape')
  return raw
    .filter(i => Number.isInteger(i?.id) && typeof i?.name === 'string')
    .map(i => ({ id: i.id, name: i.name }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** Case-insensitive search: prefix matches first, then substring. */
export function searchItems(items: MappingItem[], query: string, limit = 8): MappingItem[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const prefix: MappingItem[] = []
  const inner: MappingItem[] = []
  for (const i of items) {
    const n = i.name.toLowerCase()
    if (n.startsWith(q)) prefix.push(i)
    else if (n.includes(q)) inner.push(i)
  }
  return [...prefix, ...inner].slice(0, limit)
}

const base = (proxy?: string) => proxy?.replace(/\/$/, '')

/** Watchlist prices: proxy (with 24h averages), else direct per-item /latest (no 24h). */
export async function fetchPrices(ids: number[], proxy?: string, signal?: AbortSignal): Promise<Record<number, ItemPrice>> {
  if (!ids.length) return {}
  if (proxy) {
    try {
      return await fetchJson<Record<number, ItemPrice>>(`${base(proxy)}/prices?ids=${ids.join(',')}`, { signal })
    } catch (err) {
      if (signal?.aborted) throw err
    }
  }
  const out: Record<number, ItemPrice> = {}
  for (const id of ids) {
    const p = parseLatest(await fetchJson(`${WIKI}/latest?id=${id}`, { signal }), [id])[id]
    if (p) out[id] = { price: p }
  }
  return out
}

export async function fetchHistory(id: number, proxy?: string, signal?: AbortSignal): Promise<PriceHistory> {
  if (proxy) {
    try {
      return await fetchJson<PriceHistory>(`${base(proxy)}/history?id=${id}`, { signal })
    } catch (err) {
      if (signal?.aborted) throw err
    }
  }
  return historyFromTimeseries(await fetchJson(`${WIKI}/timeseries?timestep=24h&id=${id}`, { signal }), Date.now() / 1000)
}

export async function fetchMapping(proxy?: string, signal?: AbortSignal): Promise<MappingItem[]> {
  if (proxy) {
    try {
      return await fetchJson<MappingItem[]>(`${base(proxy)}/mapping`, { signal, timeoutMs: 20_000 })
    } catch (err) {
      if (signal?.aborted) throw err
    }
  }
  return slimMapping(await fetchJson(`${WIKI}/mapping`, { signal, timeoutMs: 30_000 }))
}
