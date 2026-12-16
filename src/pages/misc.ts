import type { PageData, PageView, Row } from './types.ts'

export function slayerPage(d: PageData): PageView {
  const s = d.slayer
  if (!s) return { title: 'Slayer', rows: ['Set a task on the phone'] }
  const spot = d.settings.slayerSpots[s.task]
  const rows: Row[] = [spot ?? 'No location set (add it on the phone)']
  return { title: `Slayer: ${s.task}`, rows }
}
