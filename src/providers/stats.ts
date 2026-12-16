import { SKILLS } from '../osrs/names.ts'
import { xpForLevel } from '../osrs/xp.ts'

export interface SkillStat {
  level: number
  xp: number
  /** False when the player is unranked in this skill (xp/level are the minimum). */
  ranked: boolean
}

/** Player stats in one shape, whether from the hiscores or a WOM snapshot. */
export interface Stats {
  name: string
  totalLevel: number
  totalXp: number
  skills: Record<string, SkillStat>
  /** Boss/activity kill counts, ranked entries only. */
  bosses: Record<string, number>
  source: 'hiscores' | 'wom'
}

export function unrankedSkill(skill: string): SkillStat {
  const level = skill === 'hitpoints' ? 10 : 1
  return { level, xp: xpForLevel(level), ranked: false }
}

/** Fill skills missing from a source with unranked defaults. */
export function completeSkills(skills: Record<string, SkillStat>): Record<string, SkillStat> {
  const out: Record<string, SkillStat> = {}
  for (const s of SKILLS) out[s] = skills[s] ?? unrankedSkill(s)
  return out
}

export const sumLevels = (skills: Record<string, SkillStat>) => Object.values(skills).reduce((a, s) => a + s.level, 0)
