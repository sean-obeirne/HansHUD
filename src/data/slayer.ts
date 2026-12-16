// Every Slayer task each master can assign, most frequent first, with the
// OSRS Wiki task weight (chance = weight / total weight). Duradel and
// Kuradal share one list. Fetched 2026-12-15. Kill locations aren't stored
// here: you set them per task on the phone's settings page.

export interface SlayerAssignment {
  task: string
  weight: number
}

export const DURADEL_TASKS: readonly SlayerAssignment[] = [
  { task: "Metal dragons", weight: 14 },
  { task: "Abyssal demons", weight: 12 },
  { task: "Bosses", weight: 12 },
  { task: "Dark beasts", weight: 11 },
  { task: "Araxytes", weight: 10 },
  { task: "Hellhounds", weight: 10 },
  { task: "Lizardmen", weight: 10 },
  { task: "TzHaar", weight: 10 },
  { task: "Black dragons", weight: 9 },
  { task: "Cave kraken", weight: 9 },
  { task: "Dagannoth", weight: 9 },
  { task: "Greater demons", weight: 9 },
  { task: "Kalphites", weight: 9 },
  { task: "Nechryael", weight: 9 },
  { task: "Smoke devils", weight: 9 },
  { task: "Aviansies", weight: 8 },
  { task: "Black demons", weight: 8 },
  { task: "Bloodvelds", weight: 8 },
  { task: "Drakes", weight: 8 },
  { task: "Gargoyles", weight: 8 },
  { task: "Red dragons", weight: 8 },
  { task: "Suqahs", weight: 8 },
  { task: "Vampyres", weight: 8 },
  { task: "Warped creatures", weight: 8 },
  { task: "Wyrms", weight: 8 },
  { task: "Aberrant spectres", weight: 7 },
  { task: "Basilisks", weight: 7 },
  { task: "Fire giants", weight: 7 },
  { task: "Fossil Island wyverns", weight: 7 },
  { task: "Gryphons", weight: 7 },
  { task: "Skeletal wyverns", weight: 7 },
  { task: "Spiritual creatures", weight: 7 },
  { task: "Trolls", weight: 6 },
  { task: "Ankou", weight: 5 },
  { task: "Aquanites", weight: 5 },
  { task: "Dust devils", weight: 5 },
  { task: "Frost dragons", weight: 5 },
  { task: "Blue dragons", weight: 4 },
  { task: "Cave horrors", weight: 4 },
  { task: "Elves", weight: 4 },
  { task: "Kurask", weight: 4 },
  { task: "Mutated zygomites", weight: 2 },
  { task: "Waterfiends", weight: 2 },
]

export const MORTIMER_TASKS: readonly SlayerAssignment[] = [
  { task: "Aberrant spectres", weight: 10 },
  { task: "Aquanites", weight: 10 },
  { task: "Banshees", weight: 10 },
  { task: "Basilisks", weight: 10 },
  { task: "Cave crawlers", weight: 10 },
  { task: "Cave horrors", weight: 10 },
  { task: "Cockatrice", weight: 10 },
  { task: "Crawling hands", weight: 10 },
  { task: "Dark beasts", weight: 10 },
  { task: "Drakes", weight: 10 },
  { task: "Gargoyles", weight: 10 },
  { task: "Gryphons", weight: 10 },
  { task: "Hydras", weight: 10 },
  { task: "Infernal mages", weight: 10 },
  { task: "Jellies", weight: 10 },
  { task: "Kurask", weight: 10 },
  { task: "Pyrefiends", weight: 10 },
  { task: "Rockslugs", weight: 10 },
  { task: "Turoth", weight: 10 },
  { task: "Venators", weight: 10 },
  { task: "Warped creatures", weight: 10 },
  { task: "Wyrms", weight: 10 },
  { task: "Abyssal demons", weight: 8 },
  { task: "Araxytes", weight: 8 },
  { task: "Bloodvelds", weight: 8 },
  { task: "Custodian stalkers", weight: 8 },
  { task: "Dust devils", weight: 8 },
  { task: "Nechryael", weight: 8 },
  { task: "Smoke devils", weight: 8 },
]

/** Chance (0..1) of a task from this master's list. */
export function taskChance(list: readonly SlayerAssignment[], task: string): number {
  const total = list.reduce((a, t) => a + t.weight, 0)
  return (list.find(t => t.task === task)?.weight ?? 0) / total
}

/** Every task across both masters, no duplicates. */
export const SLAYER_TASKS: readonly string[] = [...new Set([...DURADEL_TASKS, ...MORTIMER_TASKS].map(t => t.task))]
