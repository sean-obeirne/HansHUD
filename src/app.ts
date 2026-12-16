import { OsEventTypeList, type EvenAppBridge } from '@evenrealities/even_hub_sdk'
import { Controller } from './hud/controller.ts'
import { HudDisplay, type Display } from './hud/display.ts'
import type { KeyValueStore } from './providers/cache.ts'
import { DEFAULT_RSN } from './settings/model.ts'
import { AppStore } from './settings/store.ts'
import { mountSettings } from './settings/ui.ts'

const statusEl = document.getElementById('status')
export const setStatus = (s: string) => statusEl && (statusEl.textContent = s)

// CLICK_EVENT is 0 and protobuf omits zero values, so a tap arrives with
// `eventType` undefined. Resolve the default only when the envelope exists.
function eventTypeOf(envelope?: { eventType?: OsEventTypeList }): OsEventTypeList | null {
  if (!envelope) return null
  return envelope.eventType ?? OsEventTypeList.CLICK_EVENT
}

/** Dev only (`?demo=1`): reseed realistic data on every launch, for the simulator. */
function seedDemo(store: AppStore) {
  if (!import.meta.env.DEV || !new URLSearchParams(location.search).has('demo')) return
  store.update(s => ({
    ...s,
    rsn: DEFAULT_RSN,
    slayerSpots: { Gargoyles: 'Slayer Tower basement' },
    watchlist: [{ id: 20997, name: 'Twisted bow' }, { id: 4151, name: 'Abyssal whip' }, { id: 257, name: 'Ranarr weed' }, { id: 561, name: 'Nature rune' }, { id: 12934, name: "Zulrah's scales" }],
  }))
  store.set('slayer', { task: 'Gargoyles', total: 180, left: 143, taps: [] })
  store.set('page', 'overview')
}

/** Returns false when there is no glasses host (plain browser): the caller falls back to preview mode. */
export async function boot(bridge: EvenAppBridge, inEvenApp = true): Promise<boolean> {
  const display = new HudDisplay(bridge)
  const ok = await display.create()
  if (!ok && !inEvenApp) return false
  const store = new AppStore(bridge)
  await store.load()
  seedDemo(store)
  const hud = new Controller({ display, store, kv: bridge, onStatus: setStatus })
  mountSettings(store, bridge)
  if (!ok) {
    setStatus('Failed to create glasses page')
    return true
  }

  let onGlasses = true // false after FOREGROUND_EXIT until FOREGROUND_ENTER

  bridge.onEvenHubEvent(event => {
    const sys = eventTypeOf(event.sysEvent)
    const text = eventTypeOf(event.textEvent)
    const is = (t: OsEventTypeList) => sys === t || text === t
    if (import.meta.env.DEV) console.log('[input]', JSON.stringify({ sys, text, list: event.listEvent ? 1 : 0, page: hud.currentPage() }))

    if (is(OsEventTypeList.DOUBLE_CLICK_EVENT)) void display.exit()
    else if (is(OsEventTypeList.SCROLL_BOTTOM_EVENT)) hud.next()
    else if (is(OsEventTypeList.SCROLL_TOP_EVENT)) hud.prev()
    else if (is(OsEventTypeList.LONG_PRESS_EVENT)) hud.longPress()
    else if (is(OsEventTypeList.CLICK_EVENT)) hud.tap()
    else if (sys === OsEventTypeList.FOREGROUND_ENTER_EVENT) {
      onGlasses = true
      hud.resume()
    } else if (sys === OsEventTypeList.FOREGROUND_EXIT_EVENT) {
      onGlasses = false
      hud.pause()
    } else if (sys === OsEventTypeList.SYSTEM_EXIT_EVENT || sys === OsEventTypeList.ABNORMAL_EXIT_EVENT) hud.pause()
  })

  // Phone-side WebView suspend/resume: timers may have been frozen, so
  // redraw and refresh immediately instead of waiting for a stale setTimeout.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && onGlasses) hud.resume()
  })

  await hud.start()
  setStatus('Running')
  return true
}

/** Plain browser (no Even app): localStorage + an on-page preview of the glasses text. */
export async function bootBrowser() {
  const kv: KeyValueStore = {
    getLocalStorage: async k => localStorage.getItem(k) ?? '',
    setLocalStorage: async (k, v) => (localStorage.setItem(k, v), true),
  }
  const store = new AppStore(kv)
  await store.load()
  seedDemo(store)
  const pre = document.getElementById('preview') as HTMLPreElement
  pre.hidden = false
  const display: Display = { setText: async t => void (pre.textContent = t), invalidate: () => {} }
  const hud = new Controller({ display, store, kv })
  mountSettings(store, kv)
  document.addEventListener('keydown', e => {
    if ((e.target as HTMLElement).closest('input,select,textarea')) return
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') hud.next()
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') hud.prev()
    else if (e.key === ' ' || e.key === 'Enter') hud.tap()
    else if (e.key === 'l') hud.longPress()
    else return
    e.preventDefault()
  })
  await hud.start()
  setStatus('Browser preview (no Even bridge). Keys: arrows = swipe, space = tap, L = long press')
}
