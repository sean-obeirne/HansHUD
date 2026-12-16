import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Controller } from '../src/hud/controller.ts'
import { AppStore } from '../src/settings/store.ts'

test('controller: paging, saved page, slayer tap is a no-op; no network without RSN', async () => {
  const m = new Map<string, string>()
  const kv = { getLocalStorage: async (k: string) => m.get(k) ?? '', setLocalStorage: async (k: string, v: string) => (m.set(k, v), true) }
  const shown: string[] = []
  const display = { setText: async (t: string) => void shown.push(t), invalidate: () => {} }
  const store = new AppStore(kv)
  const realFetch = globalThis.fetch
  globalThis.fetch = (() => assert.fail('no network expected')) as never
  try {
    store.update(s => ({ ...s, rsn: '', slayerSpots: { Gargoyles: 'Slayer Tower basement' } }))
    store.set('slayer', { task: 'Gargoyles' })
    const c = new Controller({ display, store, kv })
    await c.start()
    assert.deepEqual(c.pageIds(), ['overview', 'next', 'slayer', 'ge'])
    assert.match(shown.at(-1)!, /Set your RSN/)
    c.prev() // wraps to the last page
    assert.equal(c.currentPage(), 'ge')
    c.prev()
    assert.equal(c.currentPage(), 'slayer')
    assert.match(shown.at(-1)!, /^Slayer: Gargoyles.*\nSlayer Tower basement$/s)
    const before = shown.length
    c.tap()
    assert.equal(shown.length, before)
    c.pause()
    await new Promise(r => setTimeout(r, 10))
    assert.equal(JSON.parse(m.get('rb.page.v1')!), 'slayer')
    // Old saved task data (with kill counts) still loads.
    m.set('rb.slayer.v1', JSON.stringify({ task: 'Hydras', total: 180, left: 12, taps: [] }))
    const s2 = new AppStore(kv)
    await s2.load()
    assert.deepEqual(s2.data.slayer, { task: 'Hydras' })
    const c2 = new Controller({ display, store: s2, kv })
    await c2.start()
    assert.equal(c2.currentPage(), 'slayer')
    c2.pause()
  } finally {
    globalThis.fetch = realFetch
  }
})
