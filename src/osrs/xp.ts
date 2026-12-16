// OSRS experience table. xpForLevel(L) = floor(1/4 * sum_{l=1}^{L-1} floor(l + 300 * 2^(l/7))).
// Levels 100-126 are "virtual" (no in-game effect); XP is capped at 200M.

export const MAX_XP = 200_000_000
export const MAX_LEVEL = 99
export const MAX_VIRTUAL_LEVEL = 126

const TABLE: number[] = (() => {
  const t = [0, 0] // t[L] = XP needed for level L; t[1] = 0
  let points = 0
  for (let l = 1; l < MAX_VIRTUAL_LEVEL; l++) {
    points += Math.floor(l + 300 * 2 ** (l / 7))
    t.push(Math.floor(points / 4))
  }
  return t
})()

/** XP required to reach `level` (1..126). */
export function xpForLevel(level: number): number {
  if (!Number.isInteger(level) || level < 1 || level > MAX_VIRTUAL_LEVEL) throw new RangeError(`level ${level}`)
  return TABLE[level]
}

/** Level for an XP amount, capped at 99 unless `virtual`. */
export function levelForXp(xp: number, virtual = false): number {
  const cap = virtual ? MAX_VIRTUAL_LEVEL : MAX_LEVEL
  let level = 1
  while (level < cap && xp >= TABLE[level + 1]) level++
  return level
}

export interface LevelProgress {
  level: number
  /** Next level, or undefined when maxed (99 without virtual, or 126 / 200M with). */
  next?: number
  xpLeft: number
  /** 0..1 progress from the current level to the next. */
  fraction: number
}

export function progress(xp: number, virtual = false): LevelProgress {
  const level = levelForXp(xp, virtual)
  const cap = virtual ? MAX_VIRTUAL_LEVEL : MAX_LEVEL
  if (level >= cap || xp >= MAX_XP) return { level, xpLeft: 0, fraction: 1 }
  const from = TABLE[level]
  const to = TABLE[level + 1]
  return { level, next: level + 1, xpLeft: to - xp, fraction: (xp - from) / (to - from) }
}
