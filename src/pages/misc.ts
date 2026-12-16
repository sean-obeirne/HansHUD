import { X, type PageData, type PageView, type Row } from './types.ts'

export function slayerPage(d: PageData): PageView {
  const s = d.slayer
  if (!s) return { title: 'Slayer', rows: ['Set a task on the phone'] }
  const spot = d.settings.slayerSpots[s.task]
  const rows: Row[] = [spot ?? 'No location set (add it on the phone)']
  rows.push(
    s.left > 0
      ? [{ text: `${s.left} left`, x: X.A }, { text: `of ${s.total}`, x: X.END, align: 'r' }]
      : [{ text: 'Task complete', x: X.A }, { text: `${s.total} killed`, x: X.END, align: 'r' }],
  )
  return { title: `Slayer: ${s.task}`, rows }
}
