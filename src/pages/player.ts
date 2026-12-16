import { combatLevel } from '../osrs/combat.ts'
import { age, bar, compact, commas, signed } from '../osrs/format.ts'
import { bossLabel, skillLabel } from '../osrs/names.ts'
import { progress } from '../osrs/xp.ts'
import type { Gains } from '../providers/wom.ts'
import { X, type PageData, type PageView, type Row } from './types.ts'

const HOUR = 3600_000
export const STATS_OLD_MS = 6 * HOUR
/** Fill the screen: header + 8 rows. */
export const NEXT_LEVEL_ROWS = 8
const GAINS_MAX_AGE_MS = 24 * HOUR // older gains are hidden rather than shown as "today"

/** Shared empty-state for player pages; undefined when there is data to show. */
export function playerMissing(d: PageData): Row[] | undefined {
  if (!d.settings.rsn) return ['Set your RSN on the phone']
  if (d.stats) return undefined
  if (d.notFound) return [`${d.settings.rsn} not found on the hiscores`]
  return [d.playerError ? 'No data yet (offline?)' : 'Loading...']
}

/** Lay label/value pairs out two per row. */
function pairs(items: [string, string | undefined][]): Row[] {
  const ok = items.filter((p): p is [string, string] => p[1] !== undefined)
  const rows: Row[] = []
  for (let i = 0; i < ok.length; i += 2) {
    const [a, b] = [ok[i], ok[i + 1]]
    rows.push([
      { text: a[0], x: X.A },
      { text: a[1], x: X.B, align: 'r' },
      ...(b ? [{ text: b[0], x: X.D }, { text: b[1], x: X.END, align: 'r' as const }] : []),
    ])
  }
  return rows
}

const freshGains = (d: PageData, g: PageData['gainsDay']) => (g && d.now - g.fetchedAt < GAINS_MAX_AGE_MS ? g.data : undefined)

export function overviewPage(d: PageData): PageView {
  const title = d.settings.rsn || 'HansHUD'
  const missing = playerMissing(d)
  if (missing) return { title, rows: missing }
  const s = d.stats!
  const cmb = combatLevel({
    attack: s.skills.attack.level, strength: s.skills.strength.level, defence: s.skills.defence.level,
    hitpoints: s.skills.hitpoints.level, ranged: s.skills.ranged.level, magic: s.skills.magic.level, prayer: s.skills.prayer.level,
  })
  const day = freshGains(d, d.gainsDay)
  const week = freshGains(d, d.gainsWeek)
  const wom = d.womPlayer?.data
  const rows = pairs([
    ['Total', commas(s.totalLevel)],
    ['Combat', String(cmb)],
    ['Today', day ? `${signed(day.overall.xp)} xp` : undefined],
    ['Week', week ? `${signed(week.overall.xp)} xp` : undefined],
    ['EHP', wom?.ehp !== undefined ? commas(wom.ehp) : undefined],
    ['EHB', wom?.ehb !== undefined ? commas(wom.ehb) : undefined],
  ])
  rows.push(...weeklyRows(week))
  if (d.statsAt !== undefined) {
    const ago = d.now - d.statsAt
    rows.push(`Updated ${age(Math.max(0, ago))}${ago > STATS_OLD_MS ? ' (old)' : ''}${s.source === 'wom' ? ' via WOM' : ''}`)
  }
  return { title, rows }
}

export function nextLevelPage(d: PageData): PageView {
  const title = 'Next level'
  const missing = playerMissing(d)
  if (missing) return { title, rows: missing }
  const virtual = d.settings.virtualLevels
  const cands = Object.entries(d.stats!.skills)
    .filter(([, s]) => s.ranked)
    .map(([skill, s]) => ({ skill, p: progress(s.xp, virtual) }))
    .filter(c => c.p.next !== undefined)
    .sort((a, b) => b.p.fraction - a.p.fraction || a.p.xpLeft - b.p.xpLeft)
    .slice(0, NEXT_LEVEL_ROWS)
  // Hiscores only change on logout, so always show how old the numbers are.
  const status = d.statsAt !== undefined ? age(Math.max(0, d.now - d.statsAt)) : undefined
  if (!cands.length) return { title, status, rows: [virtual ? 'Every skill is maxed' : 'All skills 99'] }
  return {
    title,
    status,
    rows: cands.map(({ skill, p }) => [
      { text: `${skillLabel(skill)} ${p.next}`, x: X.A },
      { text: compact(p.xpLeft), x: X.B, align: 'r' },
      { text: bar(p.fraction), x: X.C },
      { text: `${Math.floor(p.fraction * 100)}%`, x: X.END, align: 'r' },
    ]),
  }
}

/** This week's top 3 skills by XP (left) and top 3 bosses by KC (right). */
function weeklyRows(g: Gains | undefined): Row[] {
  if (!g) return []
  const skills = Object.entries(g.skills).filter(([, x]) => x.xp > 0).sort((a, b) => b[1].xp - a[1].xp).slice(0, 3)
  const bosses = Object.entries(g.bosses).sort((a, b) => b[1] - a[1]).slice(0, 3)
  const rows: Row[] = []
  for (let i = 0; i < Math.max(skills.length, bosses.length); i++) {
    const s = skills[i]
    const b = bosses[i]
    rows.push([
      ...(s ? [{ text: skillLabel(s[0]), x: X.A }, { text: signed(s[1].xp), x: X.B, align: 'r' as const }] : []),
      ...(b ? [{ text: bossLabel(b[0]), x: X.D }, { text: `+${commas(b[1])}`, x: X.END, align: 'r' as const }] : []),
    ])
  }
  return rows
}
