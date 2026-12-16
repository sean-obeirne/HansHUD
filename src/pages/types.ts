import type { Cached } from '../providers/cache.ts'
import type { ItemPrice, PriceHistory } from '../providers/prices.ts'
import type { Stats } from '../providers/stats.ts'
import type { SlayerTask } from '../providers/slayer.ts'
import type { Gains, WomPlayer } from '../providers/wom.ts'
import type { Settings } from '../settings/model.ts'

export type { Col, PageView, Row } from '../hud/compose.ts'

/** Everything a page may need, already chosen/merged by the app. */
export interface PageData {
  now: number
  settings: Settings
  /** Best available stats (fresher of hiscores and WOM snapshot). */
  stats?: Stats
  /** When those stats were taken (hiscores fetch time, or WOM's last update). */
  statsAt?: number
  /** RSN not found on the hiscores board / WOM. */
  notFound?: boolean
  /** Latest error text for the player data, if no data at all. */
  playerError?: string
  womPlayer?: Cached<WomPlayer>
  gainsDay?: Cached<Gains>
  gainsWeek?: Cached<Gains>
  prices?: Cached<Record<number, ItemPrice>>
  history?: Cached<Record<number, PriceHistory>>
  slayer?: SlayerTask
}

// Column tab stops (px, text width 568).
export const X = { A: 0, B: 230, C: 250, D: 300, PRICE: 400, END: 568 } as const
