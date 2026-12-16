import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SKILLS } from '../src/osrs/names.ts'
import { hiscoresUrl, parseHiscores } from '../src/providers/hiscores.ts'
import { historyFromTimeseries, mid, parse24h, parseLatest, searchItems, slimMapping } from '../src/providers/prices.ts'
import { parseWomGains, parseWomPlayer } from '../src/providers/wom.ts'
import { fixture } from './fixtures.ts'

test('hiscores: real main-board response', () => {
  const s = parseHiscores(fixture('hiscores-main.json'))
  assert.equal(s.name, 'Lynx Titan')
  assert.equal(s.totalLevel, 2278)
  assert.equal(s.totalXp, 4_600_000_000)
  assert.deepEqual(Object.keys(s.skills).sort(), [...SKILLS].sort())
  assert.deepEqual(s.skills.attack, { level: 99, xp: 200_000_000, ranked: true })
  assert.equal(s.skills.runecrafting.level, 99)
  assert.equal(s.bosses.zulrah, undefined) // -1 score = unranked, omitted
  assert.equal(s.source, 'hiscores')
})

test('hiscores: unranked skills fall back to minimum (fixture edited)', () => {
  const raw = fixture('hiscores-active.json')
  const slayer = raw.skills.find((x: any) => x.name === 'Slayer')
  Object.assign(slayer, { rank: -1, level: 1, xp: -1 })
  const hp = raw.skills.find((x: any) => x.name === 'Hitpoints')
  Object.assign(hp, { rank: -1, level: 1, xp: -1 })
  const s = parseHiscores(raw)
  assert.deepEqual(s.skills.slayer, { level: 1, xp: 0, ranked: false })
  assert.deepEqual(s.skills.hitpoints, { level: 10, xp: 1154, ranked: false })
  assert.ok(Object.keys(s.bosses).length > 0)
})

test('hiscores: rejects the 404 HTML / junk', () => {
  assert.throws(() => parseHiscores(null))
  assert.throws(() => parseHiscores({ skills: [] }))
})

test('hiscores URL per account type', () => {
  assert.equal(hiscoresUrl('Lynx Titan', 'main'), 'https://secure.runescape.com/m=hiscore_oldschool/index_lite.json?player=Lynx%20Titan')
  assert.match(hiscoresUrl('x', 'ironman'), /m=hiscore_oldschool_ironman\//)
  assert.match(hiscoresUrl('x', 'hardcore'), /m=hiscore_oldschool_hardcore_ironman\//)
  assert.match(hiscoresUrl('x', 'ultimate'), /m=hiscore_oldschool_ultimate\//)
})

test('WOM player: type, combat, EHP/EHB and snapshot stats', () => {
  const p = parseWomPlayer(fixture('wom-player.json'))
  assert.equal(p.type, 'main')
  assert.equal(p.combatLevel, 126)
  assert.ok(Math.abs(p.ehp! - 12164.17343) < 1e-6)
  assert.equal(p.ehb, 74.4)
  assert.equal(p.updatedAt, Date.parse('2026-12-15T19:30:58.337Z'))
  assert.equal(p.stats?.totalLevel, 2278)
  assert.equal(p.stats?.skills.attack.xp, 200_000_000)
  assert.equal(p.stats?.source, 'wom')
  assert.throws(() => parseWomPlayer({}))
})

test('WOM gains: overall, skills and positive boss KC only', () => {
  const g = parseWomGains(fixture('wom-gained-week-active.json'))
  assert.equal(g.overall.xp, 15_016_133)
  assert.equal(g.bosses.cerberus, 406)
  assert.ok(Object.values(g.bosses).every(k => k > 0))
  assert.ok(g.endsAt > g.startsAt)
  assert.equal(Object.keys(g.skills).length, SKILLS.length)
  const none = parseWomGains(fixture('wom-gained-week.json'))
  assert.equal(none.overall.xp, 0)
  assert.deepEqual(none.bosses, {})
})

test('prices: mid, latest, 24h', () => {
  assert.equal(mid(217, 214), 215.5)
  assert.equal(mid(null, 214), 214)
  assert.equal(mid(undefined, undefined), undefined)
  const latest = parseLatest(fixture('prices-latest.json'), [2, 20997, 999999])
  assert.equal(latest[2], 215.5)
  assert.ok(latest[20997] > 1e9)
  assert.equal(latest[999999], undefined)
  const day = parse24h(fixture('prices-24h.json'), [2])
  assert.equal(day[2], (217 + 211) / 2)
})

test('price history from the daily timeseries', () => {
  const raw = fixture('prices-timeseries-24h-20997.json')
  const last = raw.data.at(-1).timestamp
  const h = historyFromTimeseries(raw, last + 3600)
  const dayMid = (daysAgo: number) => {
    const p = raw.data.find((x: any) => x.timestamp === last - daysAgo * 86400)
    return (p.avgHighPrice + p.avgLowPrice) / 2
  }
  assert.equal(h.d7, dayMid(7))
  assert.equal(h.d30, dayMid(30))
  assert.equal(h.d182, dayMid(182))
  // Gaps: no trades that day -> nearest earlier day within 3 days, else undefined.
  const gappy = { data: [
    { timestamp: 0, avgHighPrice: 100, avgLowPrice: 100 },
    { timestamp: 86400, avgHighPrice: null, avgLowPrice: null },
  ] }
  assert.equal(historyFromTimeseries(gappy, 8 * 86400).d7, 100)
  assert.equal(historyFromTimeseries(gappy, 12 * 86400).d7, undefined)
  assert.deepEqual(historyFromTimeseries({}, 0), { d7: undefined, d30: undefined, d182: undefined })
})

test('mapping slim + search', () => {
  const items = slimMapping(fixture('prices-mapping.json'))
  assert.ok(items.every(i => Object.keys(i).length === 2))
  const r = searchItems(items, 'abyssal')
  assert.ok(r.length > 0 && r.every(i => i.name.toLowerCase().includes('abyssal')))
  assert.equal(searchItems(items, 'twisted bow')[0]?.id, 20997)
  assert.equal(searchItems(items, ' ').length, 0)
  // Prefix matches rank before substring matches.
  const names = searchItems([{ id: 1, name: 'Rune bow' }, { id: 2, name: 'Bow string' }], 'bow').map(i => i.id)
  assert.deepEqual(names, [2, 1])
})
