import { metricKey, SKILLS } from '../osrs/names.ts'
import { fetchJson } from '../net.ts'
import type { AccountType } from './hiscores.ts'
import { completeSkills, sumLevels, type SkillStat, type Stats } from './stats.ts'

export const WOM = 'https://api.wiseoldman.net/v2'
const player = (name: string) => `${WOM}/players/${encodeURIComponent(name.trim().toLowerCase())}`

export interface WomPlayer {
  type?: AccountType
  combatLevel?: number
  ehp?: number
  ehb?: number
  /** Epoch ms of WOM's last hiscores pull for this player. */
  updatedAt?: number
  stats?: Stats
}

export interface Gain {
  xp: number
  levels: number
}

export interface Gains {
  startsAt: number
  endsAt: number
  overall: Gain
  skills: Record<string, Gain>
  /** Positive KC gains only. */
  bosses: Record<string, number>
}

const TYPES: Record<string, AccountType> = { regular: 'main', ironman: 'ironman', hardcore: 'hardcore', ultimate: 'ultimate' }
const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : undefined)
const time = (x: unknown) => {
  const t = typeof x === 'string' ? Date.parse(x) : NaN
  return Number.isFinite(t) ? t : undefined
}

export function parseWomPlayer(raw: any): WomPlayer {
  if (!raw || typeof raw !== 'object' || typeof raw.username !== 'string') throw new Error('WOM: unexpected player shape')
  const snap = raw.latestSnapshot?.data
  let stats: Stats | undefined
  if (snap?.skills) {
    const skills: Record<string, SkillStat> = {}
    for (const s of SKILLS) {
      const e = snap.skills[s]
      if (e && e.experience >= 0 && e.rank !== -1) skills[s] = { level: e.level, xp: e.experience, ranked: true }
    }
    const bosses: Record<string, number> = {}
    for (const [k, b] of Object.entries<any>(snap.bosses ?? {})) if (b?.kills > 0) bosses[metricKey(k)] = b.kills
    const all = completeSkills(skills)
    const o = snap.skills.overall
    stats = {
      name: raw.displayName ?? raw.username,
      totalLevel: o?.experience >= 0 ? o.level : sumLevels(all),
      totalXp: o?.experience >= 0 ? o.experience : 0,
      skills: all,
      bosses,
      source: 'wom',
    }
  }
  return {
    type: TYPES[raw.type],
    combatLevel: num(raw.combatLevel),
    ehp: num(raw.ehp),
    ehb: num(raw.ehb),
    updatedAt: time(raw.updatedAt),
    stats,
  }
}

export function parseWomGains(raw: any): Gains {
  const d = raw?.data
  const startsAt = time(raw?.startsAt)
  const endsAt = time(raw?.endsAt)
  if (!d?.skills || startsAt === undefined || endsAt === undefined) throw new Error('WOM: unexpected gains shape')
  const gain = (e: any): Gain => ({ xp: num(e?.experience?.gained) ?? 0, levels: num(e?.level?.gained) ?? 0 })
  const skills: Record<string, Gain> = {}
  for (const s of SKILLS) if (d.skills[s]) skills[s] = gain(d.skills[s])
  const bosses: Record<string, number> = {}
  for (const [k, b] of Object.entries<any>(d.bosses ?? {})) {
    const g = num(b?.kills?.gained) ?? 0
    if (g > 0) bosses[metricKey(k)] = g
  }
  return { startsAt, endsAt, overall: gain(d.skills.overall), skills, bosses }
}

export async function fetchWomPlayer(name: string, signal?: AbortSignal): Promise<WomPlayer> {
  return parseWomPlayer(await fetchJson(player(name), { signal }))
}

/** Ask WOM to pull fresh hiscores (also starts tracking an unknown player). Returns the updated player. */
export async function requestWomUpdate(name: string, signal?: AbortSignal): Promise<WomPlayer> {
  return parseWomPlayer(await fetchJson(player(name), { method: 'POST', signal, timeoutMs: 20_000 }))
}

export type GainPeriod = 'day' | 'week' | 'month'

export async function fetchWomGains(name: string, period: GainPeriod, signal?: AbortSignal): Promise<Gains> {
  return parseWomGains(await fetchJson(`${player(name)}/gained?period=${period}`, { signal }))
}
