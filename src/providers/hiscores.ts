import { metricKey, SKILLS } from '../osrs/names.ts'
import { fetchJson } from '../net.ts'
import { completeSkills, sumLevels, type SkillStat, type Stats } from './stats.ts'

export type AccountType = 'main' | 'ironman' | 'hardcore' | 'ultimate'
export const ACCOUNT_TYPES: AccountType[] = ['main', 'ironman', 'hardcore', 'ultimate']

const BOARD: Record<AccountType, string> = {
  main: 'hiscore_oldschool',
  ironman: 'hiscore_oldschool_ironman',
  hardcore: 'hiscore_oldschool_hardcore_ironman',
  ultimate: 'hiscore_oldschool_ultimate',
}

export function hiscoresUrl(player: string, type: AccountType): string {
  return `https://secure.runescape.com/m=${BOARD[type]}/index_lite.json?player=${encodeURIComponent(player)}`
}

interface RawHiscores {
  name?: string
  skills?: { name: string; rank: number; level: number; xp: number }[]
  activities?: { name: string; rank: number; score: number }[]
}

/** Parse Jagex `index_lite.json`. Throws on an unexpected shape. */
export function parseHiscores(raw: unknown): Stats {
  const r = raw as RawHiscores
  if (!r || !Array.isArray(r.skills) || !r.skills.length) throw new Error('hiscores: unexpected response shape')
  const skills: Record<string, SkillStat> = {}
  let overall: { level: number; xp: number } | undefined
  for (const s of r.skills) {
    const key = metricKey(s.name)
    if (key === 'overall') {
      if (s.xp >= 0) overall = { level: s.level, xp: s.xp }
    } else if ((SKILLS as readonly string[]).includes(key) && s.xp >= 0 && s.rank !== -1) {
      skills[key] = { level: s.level, xp: s.xp, ranked: true }
    }
  }
  const bosses: Record<string, number> = {}
  for (const a of r.activities ?? []) if (a.score > 0) bosses[metricKey(a.name)] = a.score
  const all = completeSkills(skills)
  return {
    name: r.name ?? '',
    totalLevel: overall?.level ?? sumLevels(all),
    totalXp: overall?.xp ?? Object.values(skills).reduce((a, s) => a + s.xp, 0),
    skills: all,
    bosses,
    source: 'hiscores',
  }
}

/**
 * Hiscores via the user's proxy (Jagex sends no CORS headers), then direct
 * (in case the host WebView doesn't enforce CORS). A 404 from either means
 * "not on this hiscore board" and is rethrown as-is.
 */
export async function fetchHiscores(player: string, type: AccountType, proxyBase: string | undefined, signal?: AbortSignal): Promise<Stats> {
  const urls = [
    ...(proxyBase ? [`${proxyBase.replace(/\/$/, '')}/hiscores?player=${encodeURIComponent(player)}&type=${type}`] : []),
    hiscoresUrl(player, type),
  ]
  let lastErr: unknown
  for (const url of urls) {
    try {
      return parseHiscores(await fetchJson(url, { signal }))
    } catch (err) {
      if ((err as { status?: number }).status === 404 || signal?.aborted) throw err
      lastErr = err
    }
  }
  throw lastErr
}
