// Canonical keys follow Wise Old Man metric names (lowercase, snake_case),
// so hiscore and WOM data share one shape.

export const SKILLS = [
  'attack', 'defence', 'strength', 'hitpoints', 'ranged', 'prayer', 'magic', 'cooking',
  'woodcutting', 'fletching', 'fishing', 'firemaking', 'crafting', 'smithing', 'mining', 'herblore',
  'agility', 'thieving', 'slayer', 'farming', 'runecrafting', 'hunter', 'construction', 'sailing',
] as const
export type Skill = (typeof SKILLS)[number]

/** "Chambers of Xeric: Challenge Mode" -> "chambers_of_xeric_challenge_mode". */
export function metricKey(name: string): string {
  const k = name.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')
  return k === 'runecraft' ? 'runecrafting' : k
}

const SKILL_LABELS: Partial<Record<Skill, string>> = { runecrafting: 'Runecraft', hitpoints: 'Hitpoints' }
export function skillLabel(s: string): string {
  return SKILL_LABELS[s as Skill] ?? s.charAt(0).toUpperCase() + s.slice(1)
}

// Short display names for long boss metrics (to fit ~160 px).
const BOSS_SHORT: Record<string, string> = {
  chambers_of_xeric: 'CoX',
  chambers_of_xeric_challenge_mode: 'CoX CM',
  theatre_of_blood: 'ToB',
  theatre_of_blood_hard_mode: 'ToB HM',
  tombs_of_amascut: 'ToA',
  tombs_of_amascut_expert: 'ToA Expert',
  tombs_of_amascut_expert_mode: 'ToA Expert',
  the_corrupted_gauntlet: 'CG',
  the_gauntlet: 'Gauntlet',
  phosanis_nightmare: 'Phosani',
  thermonuclear_smoke_devil: 'Thermy',
  alchemical_hydra: 'Hydra',
  grotesque_guardians: 'Grotesques',
  commander_zilyana: 'Zilyana',
  general_graardor: 'Graardor',
  kril_tsutsaroth: "K'ril",
  kreearra: "Kree'arra",
  corporeal_beast: 'Corp',
  king_black_dragon: 'KBD',
  kalphite_queen: 'KQ',
  dagannoth_prime: 'Prime',
  dagannoth_rex: 'Rex',
  dagannoth_supreme: 'Supreme',
  crazy_archaeologist: 'Crazy Arch',
  deranged_archaeologist: 'Deranged Arch',
  barrows_chests: 'Barrows',
  abyssal_sire: 'Sire',
  phantom_muspah: 'Muspah',
  the_royal_titans: 'Royal Titans',
  the_hueycoatl: 'Hueycoatl',
  the_leviathan: 'Leviathan',
  the_whisperer: 'Whisperer',
  the_fractured_archive: 'Fractured Arch',
  doom_of_mokhaiotl: 'Doom',
  tztok_jad: 'Jad',
  tzkal_zuk: 'Zuk',
  sol_heredit: 'Sol Heredit',
  lunar_chests: 'Lunar Chests',
  shellbane_gryphon: 'Shellbane',
  chaos_elemental: 'Chaos Ele',
  giant_mole: 'Mole',
}

export function bossLabel(key: string): string {
  return BOSS_SHORT[key] ?? key.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
}
