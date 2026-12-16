import { isNotFound } from '../net.ts'
import { gePage } from '../pages/ge.ts'
import { slayerPage } from '../pages/misc.ts'
import { nextLevelPage, overviewPage } from '../pages/player.ts'
import type { PageData, PageView } from '../pages/types.ts'
import { Resource, type KeyValueStore, type Policy } from '../providers/cache.ts'
import { fetchHiscores, type AccountType } from '../providers/hiscores.ts'
import { fetchHistory, fetchPrices, type ItemPrice, type PriceHistory } from '../providers/prices.ts'
import type { Stats } from '../providers/stats.ts'
import { kill, undoKill } from '../providers/slayer.ts'
import { fetchWomGains, fetchWomPlayer, requestWomUpdate, type Gains, type WomPlayer } from '../providers/wom.ts'
import type { AppStore } from '../settings/store.ts'
import { composePage, pageIndicator } from './compose.ts'
import type { Display } from './display.ts'
import { MAX_LINES, TEXT_WIDTH } from './layout.ts'

const MIN = 60_000
const HOUR = 60 * MIN
const PLAYER: Policy = { ttlMs: 10 * MIN, retryMs: 5 * MIN, maxRetryMs: 40 * MIN, minIntervalMs: 1 * MIN }
// Auto-polls every 10 min (hiscores only change on logout); a tap may re-check after 2 min
// (the proxy caches hiscores for 2 min too).
const HISCORES: Policy = { ...PLAYER, minIntervalMs: 2 * MIN }
const PRICES: Policy = { ttlMs: 5 * MIN, retryMs: 2 * MIN, maxRetryMs: 20 * MIN, minIntervalMs: 1 * MIN }
const HISTORY: Policy = { ttlMs: 6 * HOUR, retryMs: 10 * MIN, maxRetryMs: HOUR, minIntervalMs: 5 * MIN }
const WOM_UPDATE_MS = HOUR
const TAP_REFRESH_MS = MIN
const FLASH_MS = 2000
const WOM_UPDATE_KEY = 'rb.womUpdate.v1'

export interface ControllerDeps {
  display: Display
  store: AppStore
  kv: KeyValueStore
  onStatus?: (s: string) => void
}

/** Owns refresh scheduling, page state and input. Pure logic over injected deps. */
export class Controller {
  private d: ControllerDeps
  readonly hiscores: Resource<Stats>
  readonly womPlayer: Resource<WomPlayer>
  readonly gainsDay: Resource<Gains>
  readonly gainsWeek: Resource<Gains>
  readonly prices: Resource<Record<number, ItemPrice>>
  readonly history: Resource<Record<number, PriceHistory>>
  private active = false
  private timer?: ReturnType<typeof setTimeout>
  private flashTimer?: ReturnType<typeof setTimeout>
  private abort?: AbortController
  private flash?: { text: string; until: number }
  private geDetail = -1
  private lastTapRefresh = 0
  private womUpdate = { rsn: '', at: 0 }

  constructor(d: ControllerDeps) {
    this.d = d
    const s = () => d.store.data.settings
    const rsn = () => s().rsn
    const proxy = () => s().proxyUrl || undefined
    const ids = () => s().watchlist.map(w => w.id)
    this.hiscores = new Resource(d.kv, 'rb.hiscores.v1', HISCORES, sig => fetchHiscores(rsn(), this.accountType(), proxy(), sig))
    this.womPlayer = new Resource(d.kv, 'rb.womPlayer.v1', PLAYER, async sig => {
      try {
        return await fetchWomPlayer(rsn(), sig)
      } catch (err) {
        if (!isNotFound(err)) throw err
        return this.requestUpdate(sig) // not tracked by WOM yet: this starts tracking
      }
    })
    this.gainsDay = new Resource(d.kv, 'rb.gainsDay.v1', PLAYER, sig => fetchWomGains(rsn(), 'day', sig))
    this.gainsWeek = new Resource(d.kv, 'rb.gainsWeek.v1', PLAYER, sig => fetchWomGains(rsn(), 'week', sig))
    this.prices = new Resource(d.kv, 'rb.prices.v1', PRICES, sig => fetchPrices(ids(), proxy(), sig))
    this.history = new Resource(d.kv, 'rb.history.v1', HISTORY, async sig => {
      const out: Record<number, PriceHistory> = {}
      for (const id of ids()) out[id] = await fetchHistory(id, proxy(), sig)
      return out
    })
    d.store.onChange(part => {
      if (part === 'page') return
      if (part === 'settings') {
        this.geDetail = -1
        this.applyScopes()
        if (this.active) void this.refreshDue()
      }
      this.render()
    })
  }

  private get all() {
    return [this.hiscores, this.womPlayer, this.gainsDay, this.gainsWeek, this.prices, this.history]
  }

  private accountType(): AccountType {
    const t = this.d.store.data.settings.accountType
    return t === 'auto' ? (this.womPlayer.value?.data.type ?? 'main') : t
  }

  private applyScopes() {
    const s = this.d.store.data.settings
    const rsn = s.rsn.trim().toLowerCase()
    this.womPlayer.setScope(rsn)
    this.gainsDay.setScope(rsn)
    this.gainsWeek.setScope(rsn)
    this.hiscores.setScope(rsn && `${rsn}|${this.accountType()}`)
    const ids = s.watchlist.map(w => w.id).join(',')
    this.prices.setScope(ids)
    this.history.setScope(ids)
  }

  async start() {
    try {
      const u = JSON.parse((await this.d.kv.getLocalStorage(WOM_UPDATE_KEY)) || 'null')
      if (u && typeof u.rsn === 'string' && Number.isFinite(u.at)) this.womUpdate = u
    } catch {
      /* ignore */
    }
    this.applyScopes()
    await this.womPlayer.load() // first: auto account type depends on it
    this.applyScopes()
    await Promise.all(this.all.filter(r => r !== this.womPlayer).map(r => r.load()))
    this.resume()
  }

  // ---- lifecycle ----------------------------------------------------------

  resume() {
    this.active = true
    this.abort?.abort()
    this.abort = new AbortController()
    this.d.display.invalidate() // host may have dropped our content while away
    this.render()
    void this.loop()
  }

  pause() {
    this.active = false
    clearTimeout(this.timer)
    clearTimeout(this.flashTimer)
    this.abort?.abort()
  }

  /** Refresh whatever is due, then sleep until the next minute boundary. */
  private loop = async () => {
    clearTimeout(this.timer)
    if (!this.active) return
    this.render()
    await this.refreshDue()
    if (!this.active) return
    clearTimeout(this.timer)
    this.timer = setTimeout(this.loop, MIN - (Date.now() % MIN) + 250)
  }

  // ---- data ---------------------------------------------------------------

  private async requestUpdate(signal?: AbortSignal): Promise<WomPlayer> {
    const rsn = this.d.store.data.settings.rsn.trim().toLowerCase()
    this.womUpdate = { rsn, at: Date.now() }
    void this.d.kv.setLocalStorage(WOM_UPDATE_KEY, JSON.stringify(this.womUpdate)).catch(() => {})
    return requestWomUpdate(rsn, signal)
  }

  /** At most hourly, ask WOM to pull fresh hiscores. */
  private async maybeWomUpdate(signal: AbortSignal): Promise<boolean> {
    const rsn = this.d.store.data.settings.rsn.trim().toLowerCase()
    if (!rsn || (this.womUpdate.rsn === rsn && Date.now() - this.womUpdate.at < WOM_UPDATE_MS)) return false
    try {
      const p = await this.requestUpdate(signal)
      this.womPlayer.put(p, Date.now())
      this.applyScopes()
      return true
    } catch (err) {
      console.warn('[wom] update failed', err)
      return false
    }
  }

  private pageNeeds(id: string) {
    const s = this.d.store.data.settings
    return {
      player: id === 'overview' || id === 'next',
      gains: id === 'overview',
      prices: id === 'ge' && s.watchlist.length > 0,
      history: id === 'ge' && this.geDetail >= 0,
    }
  }

  /** Refresh everything that's due. `force` = tap refresh for the current page. Returns how many fetches ran. */
  async refreshDue(force = false): Promise<number> {
    const signal = this.abort?.signal
    if (!signal || signal.aborted) return 0
    const s = this.d.store.data.settings
    const pages = this.pageIds()
    const current = this.currentPage()
    const need = this.pageNeeds(current)
    const enabled = (k: string) => pages.includes(k)
    const now = Date.now()
    const jobs: Promise<unknown>[] = []
    let started = 0
    const run = (r: Resource<unknown>, f = false) => {
      if (r.due(now, f)) started++
      jobs.push(r.refresh(now, signal, f).then(ok => ok && this.render()))
    }

    if (s.rsn && ['overview', 'next'].some(enabled)) {
      const updated = await this.maybeWomUpdate(signal)
      if (signal.aborted) return started
      if (updated) (started++, this.render())
      run(this.hiscores, force && need.player)
      run(this.womPlayer, force && need.player)
      run(this.gainsDay, (force || updated) && need.gains)
      run(this.gainsWeek, (force || updated) && need.gains)
    }
    if (s.watchlist.length && enabled('ge')) {
      if (need.prices || !this.prices.value) run(this.prices, force && need.prices)
      if (need.history || (current === 'ge' && !this.history.value)) run(this.history, force && need.history)
    }
    await Promise.all(jobs)
    this.render()
    return started
  }

  // ---- pages --------------------------------------------------------------

  pageIds(): string[] {
    const { settings } = this.d.store.data
    const ids: string[] = []
    for (const p of settings.pages) {
      if (p.enabled) ids.push(p.kind)
    }
    return ids.length ? ids : ['overview']
  }

  currentPage(): string {
    const ids = this.pageIds()
    const saved = this.d.store.data.page
    return saved && ids.includes(saved) ? saved : ids[0]
  }

  private pageData(now: number): PageData {
    const { settings, slayer } = this.d.store.data
    const h = this.hiscores.value
    const w = this.womPlayer.value
    const wAt = w?.data.updatedAt ?? w?.fetchedAt
    let stats: Stats | undefined
    let statsAt: number | undefined
    if (h && (!w?.data.stats || wAt === undefined || h.fetchedAt >= wAt)) [stats, statsAt] = [h.data, h.fetchedAt]
    else if (w?.data.stats) [stats, statsAt] = [w.data.stats, wAt]
    const err = this.hiscores.error ?? this.womPlayer.error
    return {
      now,
      settings,
      stats,
      statsAt,
      notFound: !stats && isNotFound(this.hiscores.error) && (!this.womPlayer.error || isNotFound(this.womPlayer.error)),
      playerError: err ? (err as Error).message : undefined,
      womPlayer: w,
      gainsDay: this.gainsDay.value,
      gainsWeek: this.gainsWeek.value,
      prices: this.prices.value,
      history: this.history.value,
      slayer,
    }
  }

  view(now = Date.now()): { view: PageView; indicator: string } {
    const ids = this.pageIds()
    const id = this.currentPage()
    const data = this.pageData(now)
    const byId: Record<string, () => PageView> = {
      overview: () => overviewPage(data),
      next: () => nextLevelPage(data),
      ge: () => gePage(data, this.geDetail),
      slayer: () => slayerPage(data),
    }
    let view = byId[id]?.() ?? overviewPage(data)
    if (this.flash && now < this.flash.until) view = { ...view, status: this.flash.text }
    return { view, indicator: pageIndicator(ids.indexOf(id), ids.length) }
  }

  render() {
    if (!this.active) return
    const { view, indicator } = this.view()
    void this.d.display.setText(composePage(view, indicator, TEXT_WIDTH, MAX_LINES))
  }

  private showFlash(text: string) {
    this.flash = { text, until: Date.now() + FLASH_MS }
    this.render()
    clearTimeout(this.flashTimer)
    this.flashTimer = setTimeout(() => this.render(), FLASH_MS + 50)
  }

  // ---- input --------------------------------------------------------------

  private go(delta: number) {
    const ids = this.pageIds()
    const i = ids.indexOf(this.currentPage())
    this.geDetail = -1
    this.flash = undefined
    this.d.store.set('page', ids[(i + delta + ids.length) % ids.length])
    this.render()
    void this.refreshDue() // fetch anything the new page needs (respects TTLs)
  }

  next() {
    this.go(1)
  }

  prev() {
    this.go(-1)
  }

  /** Tap: the page's action. */
  tap() {
    const id = this.currentPage()
    const { store } = this.d
    const now = Date.now()
    if (id === 'slayer') {
      if (!store.data.slayer) return
      if (store.data.slayer.left <= 0) return this.showFlash('done')
      store.set('slayer', kill(store.data.slayer, now))
      return this.showFlash('-1')
    }
    if (id === 'ge') {
      const n = store.data.settings.watchlist.length
      if (!n) return
      this.geDetail = this.geDetail + 1 >= n ? -1 : this.geDetail + 1
      this.render()
      void this.refreshDue()
      return
    }
    if (now - this.lastTapRefresh < TAP_REFRESH_MS) return this.showFlash('wait')
    this.lastTapRefresh = now
    this.flash = { text: 'refreshing', until: now + 30_000 }
    this.render()
    void this.refreshDue(true).then(
      n => (n ? ((this.flash = undefined), this.render()) : this.showFlash('up to date')),
      () => ((this.flash = undefined), this.render()),
    )
  }

  /** Long press: undo a kill on the Slayer page. */
  longPress() {
    const { store } = this.d
    if (this.currentPage() === 'slayer' && store.data.slayer) {
      store.set('slayer', undoKill(store.data.slayer))
      this.showFlash('undo')
    }
  }
}
