import { ACCOUNT_TYPES, type AccountType } from '../providers/hiscores.ts'

export type PageKind = 'overview' | 'next' | 'slayer' | 'ge'

export const PAGE_LABELS: Record<PageKind, string> = {
  overview: 'Overview (+ this week)',
  next: 'Next level',
  slayer: 'Slayer task',
  ge: 'GE watchlist',
}

export interface WatchItem {
  id: number
  name: string
}

export interface Settings {
  rsn: string
  accountType: AccountType | 'auto'
  virtualLevels: boolean
  /** Base URL of the HansHUD proxy; empty = direct + WOM only. */
  proxyUrl: string
  watchlist: WatchItem[]
  pages: { kind: PageKind; enabled: boolean }[]
  /** Your kill location per Slayer task, typed on the phone. */
  slayerSpots: Record<string, string>
}

export const MAX_WATCH = 5
export const MAX_SPOT = 80
export const DEFAULT_PROXY = 'https://obelisk.tail94e4d1.ts.net:14443'
export const DEFAULT_RSN = 'SudoNymph'
const ALL_PAGES: PageKind[] = ['overview', 'next', 'slayer', 'ge']

export function defaultSettings(): Settings {
  return {
    rsn: DEFAULT_RSN,
    accountType: 'auto',
    virtualLevels: false,
    proxyUrl: DEFAULT_PROXY,
    watchlist: [],
    pages: ALL_PAGES.map(kind => ({ kind, enabled: true })),
    slayerSpots: {},
  }
}

/** Valid OSRS display name: 1-12 of letters, digits, space, - and _. */
export const validRsn = (s: string) => /^[A-Za-z0-9 _-]{1,12}$/.test(s.trim())

/** Merge stored JSON over the defaults, dropping anything invalid. */
export function normalizeSettings(raw: unknown): Settings {
  const d = defaultSettings()
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Settings>
  const pages: Settings['pages'] = []
  // A layout saved by an older build (with pages that no longer exist) resets to the default order.
  const stale = Array.isArray(r.pages) && r.pages.some(p => !ALL_PAGES.includes(p?.kind))
  for (const p of Array.isArray(r.pages) && !stale ? r.pages : [])
    if (ALL_PAGES.includes(p?.kind) && !pages.some(x => x.kind === p.kind)) pages.push({ kind: p.kind, enabled: !!p.enabled })
  for (const kind of ALL_PAGES) if (!pages.some(p => p.kind === kind)) pages.push({ kind, enabled: true })
  return {
    rsn: typeof r.rsn === 'string' && (r.rsn === '' || validRsn(r.rsn)) ? r.rsn.trim() : d.rsn,
    accountType: r.accountType === 'auto' || ACCOUNT_TYPES.includes(r.accountType as AccountType) ? r.accountType! : d.accountType,
    virtualLevels: typeof r.virtualLevels === 'boolean' ? r.virtualLevels : d.virtualLevels,
    proxyUrl: typeof r.proxyUrl === 'string' && (r.proxyUrl === '' || /^https?:\/\/\S+$/.test(r.proxyUrl)) ? r.proxyUrl.trim() : d.proxyUrl,
    watchlist: (Array.isArray(r.watchlist) ? r.watchlist : [])
      .filter(w => Number.isInteger(w?.id) && typeof w?.name === 'string')
      .slice(0, MAX_WATCH),
    pages,
    slayerSpots: Object.fromEntries(
      Object.entries(r.slayerSpots && typeof r.slayerSpots === 'object' ? r.slayerSpots : {})
        .filter(([k, v]) => typeof v === 'string' && v.trim() && k.length <= 40)
        .map(([k, v]) => [k, (v as string).trim().slice(0, MAX_SPOT)]),
    ),
  }
}
