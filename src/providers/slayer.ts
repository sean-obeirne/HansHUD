// Slayer task countdown. Pure state updates; app.ts persists after every change.

export const MAX_TAPS = 500

export interface SlayerTask {
  task: string
  total: number
  left: number
  /** Epoch ms of kill taps, for undo. */
  taps: number[]
}

export function kill(s: SlayerTask, now: number): SlayerTask {
  if (s.left <= 0) return s
  return { ...s, left: s.left - 1, taps: [...s.taps, now].slice(-MAX_TAPS) }
}

export function undoKill(s: SlayerTask): SlayerTask {
  if (!s.taps.length || s.left >= s.total) return s
  return { ...s, left: s.left + 1, taps: s.taps.slice(0, -1) }
}
