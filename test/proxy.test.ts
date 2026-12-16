import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createProxy, parseIds, validPlayer } from '../server/proxy.ts'
import { fixture } from './fixtures.ts'

function fake() {
  const calls: string[] = []
  const handle = createProxy(async url => {
    calls.push(url)
    if (url.includes('hiscore_oldschool_ironman')) return { status: 404, body: undefined }
    if (url.includes('index_lite')) return { status: 200, body: fixture('hiscores-main.json') }
    if (url.endsWith('/latest')) return { status: 200, body: fixture('prices-latest.json') }
    if (url.endsWith('/24h')) return { status: 200, body: fixture('prices-24h.json') }
    if (url.includes('/timeseries')) return { status: 200, body: fixture('prices-timeseries-24h-20997.json') }
    if (url.endsWith('/mapping')) return { status: 200, body: fixture('prices-mapping.json') }
    return { status: 500, body: undefined }
  })
  return { calls, handle }
}

test('validation', () => {
  assert.ok(validPlayer('Lynx Titan'))
  assert.ok(!validPlayer('a'.repeat(13)))
  assert.ok(!validPlayer('x/../y'))
  assert.ok(!validPlayer(null))
  assert.deepEqual(parseIds('2,20997,2'), [2, 20997])
  assert.equal(parseIds('1,2,3,4,5,6'), undefined)
  assert.equal(parseIds('abc'), undefined)
  assert.equal(parseIds('2,3', 1), undefined)
})

test('hiscores: passthrough, cache, 404, bad input', async () => {
  const { calls, handle } = fake()
  const r = await handle('/hiscores', new URLSearchParams({ player: 'Lynx Titan', type: 'main' }))
  assert.equal(r.status, 200)
  assert.equal((r.body as any).name, 'Lynx Titan')
  await handle('/hiscores', new URLSearchParams({ player: 'lynx titan', type: 'main' }))
  assert.equal(calls.length, 1) // cached, case-insensitive
  assert.equal((await handle('/hiscores', new URLSearchParams({ player: 'Lynx Titan', type: 'ironman' }))).status, 404)
  assert.equal((await handle('/hiscores', new URLSearchParams({ player: 'Lynx Titan', type: 'rs3' }))).status, 400)
  assert.equal((await handle('/hiscores', new URLSearchParams({ player: '' }))).status, 400)
})

test('prices: slim with 24h average; history; mapping', async () => {
  const { calls, handle } = fake()
  const r = await handle('/prices', new URLSearchParams({ ids: '2,20997,999999' }))
  assert.equal(r.status, 200)
  assert.deepEqual((r.body as any)[2], { price: 215.5, avg24h: 214 })
  assert.equal((r.body as any)[999999], undefined)
  const h = await handle('/history', new URLSearchParams({ id: '20997' }))
  assert.equal(h.status, 200)
  assert.ok((h.body as any).now > 1e9)
  assert.ok('d7' in (h.body as any) && 'd182' in (h.body as any))
  const m = await handle('/mapping', new URLSearchParams())
  assert.ok(Array.isArray(m.body) && (m.body as any[]).every(i => Object.keys(i).length === 2))
  assert.equal(calls.filter(c => c.endsWith('/latest')).length, 1) // shared cache
  assert.equal((await handle('/nope', new URLSearchParams())).status, 404)
  assert.equal((await handle('/prices', new URLSearchParams({ ids: '' }))).status, 400)
})
