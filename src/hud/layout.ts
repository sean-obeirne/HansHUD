// G2 canvas: 576 x 288 per eye, origin top-left. Native firmware font only:
// fixed size, ~28 px line height, top-left aligned, no size or alignment control.
//
// One full-screen text container holds the whole page (header + rows). It is
// also the required single event-capture target.

export const SCREEN = { width: 576, height: 288 } as const

export const LAYOUT = {
  hud: { id: 1, name: 'hud', x: 0, y: 0, width: 576, height: 288, padding: 4 },
} as const

/** Usable text width in px. */
export const TEXT_WIDTH = LAYOUT.hud.width - 2 * LAYOUT.hud.padding
/** Lines that fit (header included). */
export const MAX_LINES = 9
