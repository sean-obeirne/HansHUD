export interface CombatSkills {
  attack: number
  strength: number
  defence: number
  hitpoints: number
  ranged: number
  magic: number
  prayer: number
}

/** OSRS combat level (3..126). */
export function combatLevel(s: CombatSkills): number {
  const base = 0.25 * (s.defence + s.hitpoints + Math.floor(s.prayer / 2))
  const melee = 0.325 * (s.attack + s.strength)
  const range = 0.325 * Math.floor((3 * s.ranged) / 2)
  const mage = 0.325 * Math.floor((3 * s.magic) / 2)
  return Math.floor(base + Math.max(melee, range, mage))
}
