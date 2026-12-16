import { getTextWidth, pxTruncate } from '@evenrealities/pretext'

/** A text cell placed at a pixel tab stop: left-aligned starts at x, right-aligned ends at x. */
export interface Col {
  text: string
  x: number
  align?: 'l' | 'r'
}
export type Row = string | Col[]

export interface PageView {
  title: string
  /** Header right side (status/age), shown before the page indicator. */
  status?: string
  rows: Row[]
}

const W = getTextWidth

/** pxTruncate can overshoot its budget slightly, so tighten until it fits. */
export function fit(text: string, maxPx: number): string {
  if (W(text) <= maxPx) return text
  if (maxPx <= 0) return ''
  let out = pxTruncate(text, maxPx)
  for (let room = maxPx - 2; W(out) > maxPx && room > 0; room -= 2) out = pxTruncate(text, room)
  return W(out) <= maxPx ? out : ''
}

/**
 * Lay out cells with spaces using the firmware font metrics. The font is
 * top-left aligned only, so every position is reached by padding. Cells are
 * kept at least one space apart, a left-aligned cell is truncated before it
 * runs into the next cell, and the line never exceeds `width` (it would wrap).
 */
export function composeRow(cols: Col[], width: number): string {
  const space = W(' ')
  const cells = cols.filter(c => c.text)
  let line = ''
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i]
    const lead = line ? space : 0
    let text = c.text
    if ((c.align ?? 'l') === 'l') {
      const n = cells[i + 1]
      const limit = n ? (n.align === 'r' ? n.x - W(n.text) : n.x) - space : width
      text = fit(text, Math.max(0, limit - Math.max(c.x, W(line) + lead)))
    } else {
      text = fit(text, width - W(line) - lead)
    }
    if (!text) continue
    const start = c.align === 'r' ? c.x - W(text) : c.x
    let gap = ' '.repeat(Math.max(line ? 1 : 0, Math.round((start - W(line)) / space)))
    while (gap.length > (line ? 1 : 0) && W(line + gap + text) > width) gap = gap.slice(1)
    line += gap + text
  }
  return W(line) <= width ? line : fit(line, width)
}

export function composeLine(row: Row, width: number): string {
  return typeof row === 'string' ? fit(row, width) : composeRow(row, width)
}

/** Header (title left, status + page indicator right) followed by the rows. */
export function composePage(view: PageView, indicator: string, width: number, maxLines: number): string {
  const right = [view.status, indicator].filter(Boolean).join('  ')
  const header = composeRow([{ text: view.title, x: 0 }, { text: right, x: width, align: 'r' }], width)
  return [header, ...view.rows.slice(0, maxLines - 1).map(r => composeLine(r, width))].join('\n')
}

export const DOT_ON = '●'
export const DOT_OFF = '○'

/** "●○○○" for up to 8 pages, else "3/9". */
export function pageIndicator(index: number, count: number): string {
  if (count <= 1) return ''
  if (count > 8) return `${index + 1}/${count}`
  return Array.from({ length: count }, (_, i) => (i === index ? DOT_ON : DOT_OFF)).join('')
}
