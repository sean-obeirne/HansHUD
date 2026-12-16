import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getTextWidth } from '@evenrealities/pretext'
import { composePage, composeRow, pageIndicator, type PageView } from '../src/hud/compose.ts'
import { MAX_LINES, TEXT_WIDTH } from '../src/hud/layout.ts'
import { xpForLevel } from '../src/osrs/xp.ts'
import { gePage } from '../src/pages/ge.ts'
import { slayerPage } from '../src/pages/misc.ts'
import { nextLevelPage, overviewPage } from '../src/pages/player.ts'
import type { PageData } from '../src/pages/types.ts'
import { parseHiscores } from '../src/providers/hiscores.ts'
import { parseWomGains, parseWomPlayer } from '../src/providers/wom.ts'
import { defaultSettings, normalizeSettings, type Settings } from '../src/settings/model.ts'
import { fixture } from './fixtures.ts'

const NOW = Date.UTC(2026, 11, 15, 20, 0)
const M = 60_000

function data(over: Partial<PageData> = {}, s: Partial<Settings> = {}): PageData {
  const stats = parseHiscores(fixture('hiscores-active.json'))
  // Mid-level skills so Next level / pace have something to show (fixture edited).
  stats.skills.slayer = { level: 87, xp: xpForLevel(87) + 500_000, ranked: true }
  stats.skills.agility = { level: 71, xp: xpForLevel(72) - 3_410, ranked: true }
  stats.skills.runecrafting = { level: 77, xp: xpForLevel(77) + 100_000, ranked: true }
  const week = parseWomGains(fixture('wom-gained-week-active.json'))
  return {
    now: NOW,
    settings: { ...defaultSettings(), rsn: 'maxed whip', ...s },
    stats,
    statsAt: NOW - 12 * M,
    womPlayer: { data: parseWomPlayer(fixture('wom-player-active.json')), fetchedAt: NOW - M, scope: 'x' },
    gainsDay: { data: parseWomGains(fixture('wom-gained-day-active.json')), fetchedAt: NOW - M, scope: 'x' },
    gainsWeek: { data: week, fetchedAt: NOW - M, scope: 'x' },
    ...over,
  }
}

/** Every composed line fits on one physical line, and the page fits the screen. */
function render(v: PageView, indicator = '●○○○○○○○'): string[] {
  const lines = composePage(v, indicator, TEXT_WIDTH, MAX_LINES).split('\n')
  assert.ok(lines.length <= MAX_LINES, `too many lines: ${lines.length}`)
  for (const l of lines) assert.ok(getTextWidth(l) <= TEXT_WIDTH, `too wide (${getTextWidth(l)}): ${JSON.stringify(l)}`)
  return lines
}
const has = (lines: string[], re: RegExp) => assert.ok(lines.some(l => re.test(l)), `no line matches ${re}:\n${lines.join('\n')}`)

test('composeRow: tab stops, truncation, never wider than the screen', () => {
  const r = composeRow([{ text: 'Left', x: 0 }, { text: 'Right', x: TEXT_WIDTH, align: 'r' }], TEXT_WIDTH)
  assert.ok(r.startsWith('Left ') && r.endsWith(' Right'))
  assert.ok(TEXT_WIDTH - getTextWidth(r) < 6)
  const long = composeRow([{ text: 'An extremely long item name that cannot possibly fit here', x: 0 }, { text: '1.42B', x: 400, align: 'r' }, { text: '▲2.1%', x: TEXT_WIDTH, align: 'r' }], TEXT_WIDTH)
  assert.ok(getTextWidth(long) <= TEXT_WIDTH)
  assert.match(long, /1\.42B +▲2\.1%$/)
  assert.ok(long.includes('...') || long.includes('…'))
  assert.equal(composeRow([], TEXT_WIDTH), '')
  assert.equal(composeRow([{ text: '', x: 0 }, { text: 'x', x: 100 }], TEXT_WIDTH).trim(), 'x')
})

test('page indicator', () => {
  assert.equal(pageIndicator(1, 4), '○●○○')
  assert.equal(pageIndicator(0, 1), '')
  assert.equal(pageIndicator(2, 9), '3/9')
})

test('overview', () => {
  const l = render(overviewPage(data()))
  has(l, /^maxed whip/)
  has(l, /Total +2,376 +Combat +126/)
  has(l, /Today +\+?[\d.]+[KM]? xp +Week +\+15\.0M xp/)
  has(l, /EHP/)
  has(l, /^Updated 12m ago$/)
  // Missing pieces are hidden, never faked.
  const bare = render(overviewPage(data({ gainsDay: undefined, gainsWeek: undefined, womPlayer: undefined })))
  assert.ok(!bare.some(x => /Today|Week|EHP/.test(x)))
  has(render(overviewPage(data({ statsAt: NOW - 7 * 3600_000 }))), /Updated 7h ago \(old\)/)
  // Gains older than a day aren't shown as "today".
  assert.ok(!render(overviewPage(data({ gainsDay: { ...data().gainsDay!, fetchedAt: NOW - 25 * 3600_000 } }))).some(x => /Today/.test(x)))
  has(render(overviewPage(data({}, { rsn: '' }))), /Set your RSN/)
  has(render(overviewPage(data({ stats: undefined, notFound: true }))), /not found/)
  has(render(overviewPage(data({ stats: undefined }))), /Loading/)
})

test('next level: highest % progress first', () => {
  const l = render(nextLevelPage(data()))
  assert.match(l[0], /^Next level +12m ago/) // data age in the header
  assert.match(l[1], /^Agility 72 +3,410 +●●●●●●●●●○ +9\d%$/)
  assert.equal(l.length, 4)
  // Up to 8 skills (fills the screen), highest % first.
  const many = data()
  for (const [i, k] of ['cooking', 'fishing', 'mining', 'hunter', 'thieving', 'farming', 'smithing', 'crafting', 'fletching'].entries())
    many.stats!.skills[k] = { level: 60, xp: 273_742 + i * 1000, ranked: true }
  const m = render(nextLevelPage(many))
  assert.equal(m.length, 9)
  assert.match(m[1], /^Agility 72/)
  has(render(nextLevelPage(data({ stats: parseHiscores(fixture('hiscores-main.json')) }))), /All skills 99/)
  // Lynx Titan is 200M everywhere: maxed even with virtual levels.
  has(render(nextLevelPage(data({ stats: parseHiscores(fixture('hiscores-main.json')) }, { virtualLevels: true }))), /Every skill is maxed/)
  assert.equal(render(nextLevelPage(data({}, { virtualLevels: true }))).length, 9) // 99s count toward 100+
})

test('overview includes this week\'s top skills and bosses', () => {
  const l = render(overviewPage(data()))
  assert.ok(l.length <= 8)
  has(l, /Cerberus +\+406$/)
  // No weekly gains: those rows are simply absent.
  const none = render(overviewPage(data({ gainsWeek: { data: parseWomGains(fixture('wom-gained-week.json')), fetchedAt: NOW, scope: 'x' } })))
  assert.ok(!none.some(x => /Cerberus/.test(x)))
})

test('GE list and history card', () => {
  const settings = { watchlist: [{ id: 20997, name: 'Twisted bow' }, { id: 4151, name: 'Abyssal whip' }, { id: 12934, name: "Zulrah's scales and a very long name" }] }
  const prices = { data: { 20997: { price: 1_420_000_000, avg24h: 1_390_000_000 }, 4151: { price: 1_610_000 } }, fetchedAt: NOW - M, scope: 'x' }
  const l = render(gePage(data({ prices }, settings)))
  assert.match(l[1], /^Twisted bow +1\.42B +▲2\.2%$/)
  assert.match(l[2], /^Abyssal whip +1\.61M$/) // no 24h volume: no % shown
  assert.match(l[3], /--$/)
  const history = { data: { 20997: { d7: 1_390_000_000, d30: 1_510_000_000 } }, fetchedAt: NOW, scope: 'x' }
  const card = render(gePage(data({ prices, history }, settings), 0))
  assert.match(card[0], /^Twisted bow/)
  assert.match(card[1], /^Now +1\.42B$/)
  assert.match(card[2], /^1 week ago +1\.39B +▲2\.2%$/)
  assert.match(card[3], /^1 month ago +1\.51B +▼6\.0%$/)
  assert.match(card[4], /^6 months ago +--$/)
  has(render(gePage(data({ prices: { ...prices, fetchedAt: NOW - 45 * M } }, settings))), /45m old/)
  has(render(gePage(data())), /Add items on the phone/)
})

test('slayer page shows your location for the task', () => {
  const slayer = { task: 'Gargoyles', total: 180, left: 143, taps: [] }
  const l = render(slayerPage(data({ slayer }, { slayerSpots: { Gargoyles: 'Slayer Tower basement' } })))
  assert.match(l[0], /^Slayer: Gargoyles/)
  assert.equal(l[1], 'Slayer Tower basement')
  assert.match(l[2], /^143 left +of 180$/)
  has(render(slayerPage(data({ slayer }))), /No location set/)
  has(render(slayerPage(data({ slayer: { task: 'Custom', total: 5, left: 0, taps: [] } }))), /Task complete/)
  has(render(slayerPage(data())), /Set a task/)
})

test('defaults: SudoNymph, GE watchlist is the last page', () => {
  const d = defaultSettings()
  assert.equal(d.rsn, 'SudoNymph')
  assert.deepEqual(d.pages.map(p => p.kind), ['overview', 'next', 'slayer', 'ge'])
})

test('a page layout saved by an older build resets to the default order', () => {
  const s = normalizeSettings({ pages: [{ kind: 'ge', enabled: true }, { kind: 'timers', enabled: true }, { kind: 'slayer', enabled: false }] })
  assert.deepEqual(s.pages.map(p => p.kind), ['overview', 'next', 'slayer', 'ge'])
  assert.ok(s.pages.every(p => p.enabled))
})

test('slayer task lists and saved locations', async () => {
  const { DURADEL_TASKS, MORTIMER_TASKS, SLAYER_TASKS, taskChance } = await import('../src/data/slayer.ts')
  assert.equal(DURADEL_TASKS.length, 43)
  assert.equal(MORTIMER_TASKS.length, 29)
  assert.equal(SLAYER_TASKS.length, 55)
  const names = (l: readonly { task: string }[]) => l.map(t => t.task)
  for (const t of ['Bosses', 'Metal dragons', 'Frost dragons', 'TzHaar']) assert.ok(names(DURADEL_TASKS).includes(t), t)
  for (const t of ['Venators', 'Hydras', 'Rockslugs', 'Cockatrice', 'Gargoyles']) assert.ok(names(MORTIMER_TASKS).includes(t), t)
  // Most frequent first (Wiki task weight).
  for (const l of [DURADEL_TASKS, MORTIMER_TASKS]) for (let i = 1; i < l.length; i++) assert.ok(l[i - 1].weight >= l[i].weight)
  assert.equal(DURADEL_TASKS[0].task, 'Metal dragons')
  assert.ok(Math.abs(taskChance(DURADEL_TASKS, 'Metal dragons') - 14 / 327) < 1e-9)
  const s = normalizeSettings({ slayerSpots: { Gargoyles: '  Slayer Tower  ', Hydras: '', Bad: 5 } })
  assert.deepEqual(s.slayerSpots, { Gargoyles: 'Slayer Tower' })
})

test('settings normalization drops junk and keeps every page once', () => {
  const s = normalizeSettings({ rsn: 'way too long a name!!', accountType: 'rs3', pages: [{ kind: 'ge', enabled: false }, { kind: 'ge', enabled: true }], watchlist: [{ id: 1, name: 'a' }, { id: 'x' }] })
  assert.equal(s.rsn, 'SudoNymph') // invalid stored name falls back to the default
  assert.equal(s.accountType, 'auto')
  assert.equal(s.pages[0].kind, 'ge')
  assert.equal(s.pages[0].enabled, false)
  assert.equal(s.pages.length, 4)
  assert.equal(s.watchlist.length, 1)
})
