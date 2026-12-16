import { age, compact, pctChange } from '../osrs/format.ts'
import { X, type PageData, type PageView } from './types.ts'

const PRICE_OLD_MS = 30 * 60_000

/** `detail` = -1 for the list, else the watchlist index whose history card to show. */
export function gePage(d: PageData, detail = -1): PageView {
  const list = d.settings.watchlist
  if (!list.length) return { title: 'GE watchlist', rows: ['Add items on the phone'] }
  const prices = d.prices?.data ?? {}
  const pAge = d.prices ? d.now - d.prices.fetchedAt : undefined
  const status = pAge !== undefined && pAge > PRICE_OLD_MS ? age(pAge).replace(' ago', ' old') : undefined

  if (detail >= 0 && detail < list.length) {
    const item = list[detail]
    const now = prices[item.id]?.price
    const h = d.history?.data?.[item.id]
    const row = (label: string, then?: number) => [
      { text: label, x: X.A },
      { text: then ? compact(then) : '--', x: X.D, align: 'r' as const },
      { text: (now && then && pctChange(now, then)) || '', x: X.END, align: 'r' as const },
    ]
    return {
      title: item.name,
      status,
      rows: [
        [{ text: 'Now', x: X.A }, { text: now ? compact(now) : '--', x: X.D, align: 'r' }],
        row('1 week ago', h?.d7),
        row('1 month ago', h?.d30),
        row('6 months ago', h?.d182),
      ],
    }
  }

  if (!d.prices) return { title: 'GE watchlist', rows: ['Loading prices...'] }
  return {
    title: 'GE watchlist',
    status,
    rows: list.map(item => {
      const p = prices[item.id]
      return [
        { text: item.name, x: X.A },
        { text: p ? compact(p.price) : '--', x: X.PRICE, align: 'r' as const },
        { text: (p?.avg24h && pctChange(p.price, p.avg24h)) || '', x: X.END, align: 'r' as const },
      ]
    }),
  }
}
