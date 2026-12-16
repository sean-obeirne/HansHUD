import { DURADEL_TASKS, MORTIMER_TASKS, taskChance, type SlayerAssignment } from '../data/slayer.ts'
import { compact, pctChange } from '../osrs/format.ts'
import { Resource, type KeyValueStore } from '../providers/cache.ts'
import { ACCOUNT_TYPES } from '../providers/hiscores.ts'
import { fetchHistory, fetchMapping, fetchPrices, searchItems, type MappingItem } from '../providers/prices.ts'
import { MAX_SPOT, MAX_WATCH, PAGE_LABELS, validRsn } from './model.ts'
import type { AppStore } from './store.ts'

const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const TYPE_LABELS: Record<string, string> = { auto: 'Auto (from WOM)', main: 'Main', ironman: 'Ironman', hardcore: 'Hardcore ironman', ultimate: 'Ultimate ironman' }

const pct = (list: readonly SlayerAssignment[], task: string) => `${(taskChance(list, task) * 100).toFixed(1)}%`

/** One master's tasks, most frequent first, each with a location field. */
function spotGroup(title: string, list: readonly SlayerAssignment[], spots: Record<string, string>): string {
  const set = list.filter(a => spots[a.task]).length
  return `<details><summary><b>${title}</b> <small>${set}/${list.length} set · most frequent first</small></summary>
    ${list.map(({ task: t }) => `<label class="spot">${esc(t)} <small>${pct(list, t)}</small><input data-act="spot" data-task="${esc(t)}" value="${esc(spots[t] ?? '')}" maxlength="${MAX_SPOT}" placeholder="e.g. Catacombs of Kourend" autocomplete="off"></label>`).join('')}
  </details>`
}

/** Phone-side settings page (the Even app shows the plugin's WebView). */
export function mountSettings(store: AppStore, kv: KeyValueStore) {
  const root = document.getElementById('settings')!
  root.hidden = false
  const mapping = new Resource<MappingItem[]>(
    kv, 'rb.mapping.v1',
    { ttlMs: 24 * 3600_000, retryMs: 60_000, maxRetryMs: 600_000, minIntervalMs: 30_000 },
    sig => fetchMapping(store.data.settings.proxyUrl || undefined, sig),
    x => Array.isArray(x),
  )
  mapping.setScope('all')
  let mappingLoaded = false
  let query = ''
  let picked: { item: MappingItem; text?: string } | undefined

  const $ = <T extends HTMLElement>(sel: string) => root.querySelector(sel) as T

  function render() {
    const { settings: s, slayer } = store.data
    root.innerHTML = `
<section><h2>Player</h2>
  <label>RSN <input id="rsn" value="${esc(s.rsn)}" maxlength="12" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
  <label>Account <select id="acct">${['auto', ...ACCOUNT_TYPES].map(t => `<option value="${t}" ${s.accountType === t ? 'selected' : ''}>${TYPE_LABELS[t]}</option>`).join('')}</select></label>
  <label class="row"><input type="checkbox" id="virt" ${s.virtualLevels ? 'checked' : ''}> Virtual levels (past 99)</label>
  <label>Proxy URL <input id="proxy" value="${esc(s.proxyUrl)}" placeholder="empty = direct + WOM only" autocapitalize="off" spellcheck="false"></label>
</section>

<section><h2>Pages</h2>
  ${s.pages.map((p, i) => `<div class="item"><label class="row grow"><input type="checkbox" data-act="page-toggle" data-i="${i}" ${p.enabled ? 'checked' : ''}> ${PAGE_LABELS[p.kind]}</label>
    <button data-act="page-up" data-i="${i}" ${i === 0 ? 'disabled' : ''}>▲</button><button data-act="page-down" data-i="${i}" ${i === s.pages.length - 1 ? 'disabled' : ''}>▼</button></div>`).join('')}
  <p class="hint">On the glasses: swipe = change page, tap = refresh / page action, double tap = exit.</p>
</section>

<section><h2>GE watchlist <small>${s.watchlist.length}/${MAX_WATCH}</small></h2>
  ${s.watchlist.map((w, i) => `<div class="item"><span class="grow">${esc(w.name)}</span><button data-act="watch-up" data-i="${i}" ${i === 0 ? 'disabled' : ''}>▲</button><button data-act="watch-del" data-i="${i}">Remove</button></div>`).join('')}
  <input id="search" placeholder="Search items..." value="${esc(query)}" autocomplete="off" spellcheck="false">
  <div id="results"></div>
  <div id="picked"></div>
</section>

<section><h2>Slayer task</h2>
  ${slayer ? `<div class="item"><span class="grow"><b>${esc(slayer.task)}</b>: ${slayer.left} left of ${slayer.total}</span>
    <button data-act="slayer-minus">−1</button><button data-act="slayer-plus">+1</button><button data-act="slayer-clear">Clear</button></div>` : ''}
  <div class="item"><select id="stask" class="grow"><option value="">Pick a task...</option>${([['Duradel / Kuradal', DURADEL_TASKS], ['Mortimer', MORTIMER_TASKS]] as const).map(([g, list]) => `<optgroup label="${g}">${list.map(({ task: t }) => `<option value="${esc(t)}">${esc(t)}${s.slayerSpots[t] ? '' : ' (no location)'}</option>`).join('')}</optgroup>`).join('')}</select><input id="samt" type="number" min="1" placeholder="Amount" class="num2"><button data-act="slayer-set">Set</button></div>
  ${slayer ? `<p class="hint">Location: ${esc(s.slayerSpots[slayer.task] ?? 'not set, add it below')}</p>` : ''}
  <p class="hint">Glasses: tap = −1 kill, long press = undo.</p>
</section>

<section><h2>Slayer locations</h2>
  <p class="hint">Where you kill each task. Shown on the glasses' Slayer page. Tasks both masters assign share one location.</p>
  ${spotGroup('Duradel / Kuradal', DURADEL_TASKS, s.slayerSpots)}
  ${spotGroup('Mortimer', MORTIMER_TASKS, s.slayerSpots)}
</section>`
    renderResults()
    renderPicked()
  }

  function renderResults() {
    const el = $('#results')
    if (!el) return
    if (!query.trim()) return void (el.innerHTML = '')
    if (!mapping.value) return void (el.innerHTML = `<p class="hint">${mapping.error ? 'Item list unavailable' : 'Loading item list...'}</p>`)
    const hits = searchItems(mapping.value.data, query)
    el.innerHTML = hits.map(i => `<button class="result" data-act="pick" data-id="${i.id}">${esc(i.name)}</button>`).join('') || '<p class="hint">No matches</p>'
  }

  function renderPicked() {
    const el = $('#picked')
    if (!el || !picked) return el && void (el.innerHTML = '')
    const full = store.data.settings.watchlist.length >= MAX_WATCH
    const have = store.data.settings.watchlist.some(w => w.id === picked!.item.id)
    el.innerHTML = `<div class="card"><b>${esc(picked.item.name)}</b><pre>${picked.text ?? 'Loading prices...'}</pre>
      <button data-act="watch-add" ${full || have ? 'disabled' : ''}>${have ? 'In watchlist' : full ? 'Watchlist full' : 'Add to watchlist'}</button></div>`
  }

  async function pick(item: MappingItem) {
    picked = { item }
    renderPicked()
    const proxy = store.data.settings.proxyUrl || undefined
    try {
      const [p, h] = await Promise.all([fetchPrices([item.id], proxy), fetchHistory(item.id, proxy)])
      const now = p[item.id]?.price
      const line = (label: string, v?: number) => `${label.padEnd(13)}${(v ? compact(v) : '--').padStart(7)}  ${(now && v && pctChange(now, v)) || ''}`
      if (picked?.item.id === item.id)
        picked.text = [line('Now', now), line('1 week ago', h.d7), line('1 month ago', h.d30), line('6 months ago', h.d182)].join('\n')
    } catch (err) {
      if (picked?.item.id === item.id) picked.text = `Prices unavailable: ${(err as Error).message}`
    }
    renderPicked()
  }

  const num = (sel: string) => Number(($(sel) as HTMLInputElement)?.value)
  const swap = <T,>(xs: T[], i: number, j: number) => {
    const a = [...xs]
    ;[a[i], a[j]] = [a[j], a[i]]
    return a
  }

  root.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest('[data-act]') as HTMLElement | null
    if (!b || b.tagName === 'INPUT') return
    const i = Number(b.dataset.i)
    const id = b.dataset.id!
    switch (b.dataset.act) {
      case 'page-up': return store.update(x => ({ ...x, pages: swap(x.pages, i, i - 1) }))
      case 'page-down': return store.update(x => ({ ...x, pages: swap(x.pages, i, i + 1) }))
      case 'watch-up': return store.update(x => ({ ...x, watchlist: swap(x.watchlist, i, i - 1) }))
      case 'watch-del': return store.update(x => ({ ...x, watchlist: x.watchlist.filter((_, j) => j !== i) }))
      case 'pick': {
        const item = mapping.value?.data.find(m => m.id === Number(id))
        if (item) void pick(item)
        return
      }
      case 'watch-add':
        if (picked) store.update(x => ({ ...x, watchlist: [...x.watchlist, { id: picked!.item.id, name: picked!.item.name }] }))
        query = ''
        picked = undefined
        return render()
      case 'slayer-set': {
        const task = (($('#stask') as unknown as HTMLSelectElement)?.value ?? '').trim()
        const amt = Math.floor(num('#samt'))
        if (!task || !(amt > 0)) return
        return store.set('slayer', { task, total: amt, left: amt, taps: [] })
      }
      case 'slayer-minus': {
        const sl = store.data.slayer
        return sl && store.set('slayer', { ...sl, left: Math.max(0, sl.left - 1) })
      }
      case 'slayer-plus': {
        const sl = store.data.slayer
        return sl && store.set('slayer', { ...sl, left: Math.min(sl.total, sl.left + 1) })
      }
      case 'slayer-clear': return store.set('slayer', undefined)
    }
  })

  root.addEventListener('change', e => {
    const t = e.target as HTMLInputElement
    switch (t.dataset.act ?? t.id) {
      case 'spot': {
        const task = t.dataset.task!
        const v = t.value.trim()
        return store.update(x => {
          const spots = { ...x.slayerSpots }
          if (v) spots[task] = v
          else delete spots[task]
          return { ...x, slayerSpots: spots }
        })
      }
      case 'rsn':
        if (t.value.trim() && !validRsn(t.value)) return alert('RSN: 1-12 letters, numbers, spaces, - or _')
        return store.update(x => ({ ...x, rsn: t.value.trim() }))
      case 'acct': return store.update(x => ({ ...x, accountType: t.value as never }))
      case 'virt': return store.update(x => ({ ...x, virtualLevels: t.checked }))
      case 'proxy': return store.update(x => ({ ...x, proxyUrl: t.value.trim().replace(/\/$/, '') }))
      case 'page-toggle': return store.update(x => ({ ...x, pages: x.pages.map((p, j) => (j === Number(t.dataset.i) ? { ...p, enabled: t.checked } : p)) }))
    }
  })

  let searchTimer: ReturnType<typeof setTimeout> | undefined
  root.addEventListener('input', e => {
    const t = e.target as HTMLInputElement
    if (t.id !== 'search') return
    query = t.value
    clearTimeout(searchTimer)
    searchTimer = setTimeout(renderResults, 150)
  })
  root.addEventListener('focusin', async e => {
    if ((e.target as HTMLElement).id !== 'search' || mappingLoaded) return
    mappingLoaded = true
    await mapping.load()
    renderResults()
    if (await mapping.refresh(Date.now())) renderResults()
    else if (!mapping.value) {
      mappingLoaded = false // allow retry on next focus
      renderResults()
    }
  })

  // Re-render on data changes, but never while the user is typing in a field
  // (it would steal focus); typing fields commit on 'change' anyway.
  store.onChange(() => {
    const a = document.activeElement as HTMLElement | null
    if (a && root.contains(a) && a.matches('input:not([type=checkbox]),select')) return
    render()
  })
  root.addEventListener('focusout', () => setTimeout(() => {
    if (!root.contains(document.activeElement) || document.activeElement === document.body) render()
  }, 0))
  setInterval(() => {
    // Keep relative times fresh while the phone page is visible.
    if (document.visibilityState === 'visible' && !root.contains(document.activeElement)) render()
  }, 30_000)
  render()
}

