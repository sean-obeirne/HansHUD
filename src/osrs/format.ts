// Pure text formatting for the HUD. Only glyphs the firmware font renders.

const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR

export const commas = (n: number) => Math.round(n).toLocaleString('en-US')

/** 3 significant digits with K/M/B; exact with commas below 10,000. */
export function compact(n: number): string {
  const sign = n < 0 ? '-' : ''
  const a = Math.abs(n)
  if (a < 10_000) return sign + commas(a)
  const units: [number, string][] = [[1e3, 'K'], [1e6, 'M'], [1e9, 'B']]
  for (let i = 0; i < units.length; i++) {
    const [div, u] = units[i]
    const v = a / div
    const digits = v < 10 ? 2 : v < 100 ? 1 : 0
    const s = v.toFixed(digits)
    // Rounding can carry into the next unit (999,950 -> "1000K"): use the next one.
    if (Number(s) >= 1000 && i < units.length - 1) continue
    return sign + s + u
  }
  return sign + a.toExponential(2)
}

export const signed = (n: number) => (n > 0 ? '+' : '') + compact(n)

/** Relative change as "▲2.1%", "▼0.4%", "0.0%". Undefined when not computable. */
export function pctChange(now: number, then: number): string | undefined {
  if (!(now > 0) || !(then > 0)) return undefined
  const pct = ((now - then) / then) * 100
  const mag = Math.abs(pct)
  const text = mag >= 100 ? mag.toFixed(0) : mag.toFixed(1)
  if (Number(text) === 0) return '0.0%'
  return (pct > 0 ? '▲' : '▼') + text + '%'
}

/** Data age: "just now", "12m ago", "3h ago", "2d ago". */
export function age(ms: number): string {
  if (ms < MIN) return 'just now'
  if (ms < HOUR) return `${Math.floor(ms / MIN)}m ago`
  if (ms < DAY) return `${Math.floor(ms / HOUR)}h ago`
  return `${Math.floor(ms / DAY)}d ago`
}

/** Progress bar of `n` glyphs, floored so it is never full before 100%. */
export function bar(fraction: number, n = 10, full = '●', empty = '○'): string {
  const k = Math.max(0, Math.min(n, Math.floor(fraction * n + 1e-9)))
  return full.repeat(k) + empty.repeat(n - k)
}

/** Elapsed time, floored: "0m", "45m", "1h 15m", "2d 3h". */
export function duration(ms: number): string {
  const m = Math.max(0, Math.floor(ms / MIN))
  if (m < 60) return `${m}m`
  if (m < 24 * 60) return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`
  const h = Math.floor(m / 60)
  return `${Math.floor(h / 24)}d ${h % 24}h`
}
