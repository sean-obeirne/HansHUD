import assert from 'node:assert/strict'
import { test } from 'node:test'
import { combatLevel } from '../src/osrs/combat.ts'
import { age, bar, commas, compact, duration, pctChange, signed } from '../src/osrs/format.ts'
import { bossLabel, metricKey, skillLabel } from '../src/osrs/names.ts'
import { levelForXp, MAX_XP, progress, xpForLevel } from '../src/osrs/xp.ts'

test('XP table matches known values', () => {
  assert.equal(xpForLevel(1), 0)
  assert.equal(xpForLevel(2), 83)
  assert.equal(xpForLevel(50), 101_333)
  assert.equal(xpForLevel(92), 6_517_253)
  assert.equal(xpForLevel(99), 13_034_431)
  assert.equal(xpForLevel(120), 104_273_167)
  assert.equal(xpForLevel(126), 188_884_740)
  assert.throws(() => xpForLevel(0))
  assert.throws(() => xpForLevel(127))
})

test('levelForXp at boundaries, with and without virtual levels', () => {
  assert.equal(levelForXp(0), 1)
  assert.equal(levelForXp(82), 1)
  assert.equal(levelForXp(83), 2)
  assert.equal(levelForXp(13_034_430), 98)
  assert.equal(levelForXp(13_034_431), 99)
  assert.equal(levelForXp(50_000_000), 99)
  assert.equal(levelForXp(50_000_000, true), 112)
  assert.equal(levelForXp(MAX_XP, true), 126)
})

test('progress', () => {
  const p = progress(xpForLevel(70) + (xpForLevel(71) - xpForLevel(70)) / 2)
  assert.equal(p.level, 70)
  assert.equal(p.next, 71)
  assert.ok(Math.abs(p.fraction - 0.5) < 1e-6)
  assert.equal(p.xpLeft, xpForLevel(71) - (xpForLevel(70) + (xpForLevel(71) - xpForLevel(70)) / 2))
  // Maxed without virtual levels.
  assert.deepEqual(progress(20_000_000), { level: 99, xpLeft: 0, fraction: 1 })
  // Virtual: 99 -> 100.
  const v = progress(13_034_431, true)
  assert.equal(v.next, 100)
  assert.equal(v.xpLeft, xpForLevel(100) - 13_034_431)
  assert.equal(progress(MAX_XP, true).next, undefined)
})

test('combat level formula', () => {
  const s = { attack: 1, strength: 1, defence: 1, hitpoints: 10, ranged: 1, magic: 1, prayer: 1 }
  assert.equal(combatLevel(s), 3)
  assert.equal(combatLevel({ attack: 99, strength: 99, defence: 99, hitpoints: 99, ranged: 99, magic: 99, prayer: 99 }), 126)
  // Ranger: 0.25*(99+99+21) + 0.325*floor(1.5*99) = 54.75 + 48.1 -> 102
  assert.equal(combatLevel({ ...s, ranged: 99, defence: 99, hitpoints: 99, prayer: 43 }), 102)
  // Magic dominates when higher than melee.
  assert.equal(combatLevel({ ...s, magic: 99, hitpoints: 10 }), 50)
})

test('compact number formatting edges', () => {
  assert.equal(compact(0), '0')
  assert.equal(compact(212), '212')
  assert.equal(compact(9_999), '9,999')
  assert.equal(compact(10_000), '10.0K')
  assert.equal(compact(41_234), '41.2K')
  assert.equal(compact(450_000), '450K')
  assert.equal(compact(999_499), '999K')
  assert.equal(compact(999_950), '1.00M')
  assert.equal(compact(1_000_000), '1.00M')
  assert.equal(compact(1_610_000), '1.61M')
  assert.equal(compact(12_340_000), '12.3M')
  assert.equal(compact(999_999_999), '1.00B')
  assert.equal(compact(1_420_000_000), '1.42B')
  assert.equal(compact(-41_234), '-41.2K')
  assert.equal(signed(1_240_000), '+1.24M')
  assert.equal(signed(0), '0')
  assert.equal(commas(6812.4), '6,812')
})

test('pctChange', () => {
  assert.equal(pctChange(102.1, 100), '▲2.1%')
  assert.equal(pctChange(99.6, 100), '▼0.4%')
  assert.equal(pctChange(100.01, 100), '0.0%')
  assert.equal(pctChange(250, 100), '▲150%')
  assert.equal(pctChange(100, 0), undefined)
  assert.equal(pctChange(0, 100), undefined)
})

test('age / duration', () => {
  const M = 60_000, H = 60 * M, D = 24 * H
  assert.equal(age(10_000), 'just now')
  assert.equal(age(12 * M), '12m ago')
  assert.equal(age(7 * H), '7h ago')
  assert.equal(age(3 * D), '3d ago')
  assert.equal(duration(59_000), '0m')
  assert.equal(duration(75 * M), '1h 15m')
  assert.equal(duration(2 * D + 3 * H), '2d 3h')
})

test('bar never shows full before 100%', () => {
  assert.equal(bar(0), '○○○○○○○○○○')
  assert.equal(bar(0.71), '●●●●●●●○○○')
  assert.equal(bar(0.999), '●●●●●●●●●○')
  assert.equal(bar(1), '●●●●●●●●●●')
  assert.equal(bar(0.5, 4, '●', '·'), '●●··')
})

test('names', () => {
  assert.equal(metricKey('Chambers of Xeric: Challenge Mode'), 'chambers_of_xeric_challenge_mode')
  assert.equal(metricKey("Kree'Arra"), 'kreearra')
  assert.equal(metricKey("K'ril Tsutsaroth"), 'kril_tsutsaroth')
  assert.equal(metricKey('Runecraft'), 'runecrafting')
  assert.equal(metricKey('TzKal-Zuk'), 'tzkal_zuk')
  assert.equal(skillLabel('runecrafting'), 'Runecraft')
  assert.equal(skillLabel('slayer'), 'Slayer')
  assert.equal(bossLabel('chambers_of_xeric'), 'CoX')
  assert.equal(bossLabel('vorkath'), 'Vorkath')
  assert.equal(bossLabel('duke_sucellus'), 'Duke Sucellus')
})
