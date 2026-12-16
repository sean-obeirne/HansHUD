import assert from 'node:assert/strict'
import { test } from 'node:test'
import { nextAttemptAt, Resource, type Policy } from '../src/providers/cache.ts'
import { kill, undoKill, type SlayerTask } from '../src/providers/slayer.ts'

const M = 60_000
const P: Policy = { ttlMs: 10 * M, retryMs: 5 * M, maxRetryMs: 40 * M, minIntervalMs: 1 * M }

test('nextAttemptAt: TTL, backoff, floor, force', () => {
  assert.equal(nextAttemptAt({ failures: 0 }, P), 0)
  const fresh = { value: { data: 1, fetchedAt: 1000, scope: 'a' }, lastAttemptAt: 1000, failures: 0 }
  assert.equal(nextAttemptAt(fresh, P), 1000 + 10 * M)
  assert.equal(nextAttemptAt(fresh, P, true), 1000 + M)
  const failed = (n: number) => ({ lastAttemptAt: 0, failures: n })
  assert.equal(nextAttemptAt(failed(1), P), 5 * M)
  assert.equal(nextAttemptAt(failed(2), P), 10 * M)
  assert.equal(nextAttemptAt(failed(4), P), 40 * M)
  assert.equal(nextAttemptAt(failed(9), P), 40 * M)
})

function memStore() {
  const m = new Map<string, string>()
  return { m, getLocalStorage: async (k: string) => m.get(k) ?? '', setLocalStorage: async (k: string, v: string) => (m.set(k, v), true) }
}

test('Resource: fetch, persist, reload, scope change, backoff', async () => {
  const store = memStore()
  let calls = 0
  let fail = false
  const r = new Resource<number>(store, 'k', P, async () => {
    calls++
    if (fail) throw new Error('boom')
    return 42
  })
  assert.equal(await r.refresh(Date.now()), false) // no scope yet
  r.setScope('zezima')
  assert.equal(await r.refresh(Date.now()), true)
  assert.equal(r.value?.data, 42)
  assert.equal(await r.refresh(Date.now()), false) // within TTL
  assert.equal(calls, 1)
  await new Promise(res => setTimeout(res, 0))
  const r2 = new Resource<number>(store, 'k', P, async () => 0)
  r2.setScope('zezima')
  await r2.load()
  assert.equal(r2.value?.data, 42)
  const r3 = new Resource<number>(store, 'k', P, async () => 0)
  r3.setScope('someone else')
  await r3.load()
  assert.equal(r3.value, undefined)
  // Failure keeps the old value and backs off.
  fail = true
  const t = Date.now() + 11 * M
  assert.equal(await r.refresh(t), false)
  assert.equal(r.value?.data, 42)
  assert.equal(r.state.failures, 1)
  assert.equal(r.due(t + 4 * M), false)
  assert.equal(r.due(t + 5 * M), true)
  r.setScope('new name')
  assert.equal(r.value, undefined)
})

test('slayer countdown', () => {
  let s: SlayerTask = { task: 'Gargoyles', total: 2, left: 2, taps: [] }
  s = kill(s, 1)
  s = kill(s, 2)
  assert.equal(s.left, 0)
  assert.equal(kill(s, 3), s)
  s = undoKill(s)
  assert.equal(s.left, 1)
  s = undoKill(undoKill(s))
  assert.equal(s.left, 2)
})
