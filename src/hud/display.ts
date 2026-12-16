import {
  CreateStartUpPageContainer,
  RebuildPageContainer,
  StartUpPageCreateResult,
  TextContainerProperty,
  TextContainerUpgrade,
  type EvenAppBridge,
} from '@evenrealities/even_hub_sdk'
import { LAYOUT } from './layout.ts'

export interface Display {
  setText(content: string): Promise<void>
  invalidate(): void
}

/**
 * Thin wrapper over the glasses page. Calls are serialized, and the last
 * content is remembered so identical text is never re-sent over Bluetooth.
 */
export class HudDisplay implements Display {
  private bridge: EvenAppBridge
  private queue: Promise<unknown> = Promise.resolve()
  private shown?: string

  constructor(bridge: EvenAppBridge) {
    this.bridge = bridge
  }

  async create(): Promise<boolean> {
    const c = LAYOUT.hud
    const page = {
      containerTotalNum: 1,
      textObject: [
        new TextContainerProperty({
          xPosition: c.x, yPosition: c.y, width: c.width, height: c.height,
          containerID: c.id, containerName: c.name,
          content: ' ', borderWidth: 0, paddingLength: c.padding, isEventCapture: 1,
        }),
      ],
    }
    const result = await this.bridge.createStartUpPageContainer(new CreateStartUpPageContainer(page))
    if (result === StartUpPageCreateResult.success) return true
    // The startup page can only be created once per session; after a WebView
    // reload the host rejects a second create. Replace the existing page instead.
    console.warn('[display] create returned', result, '- trying rebuild')
    const rebuilt = await this.bridge.rebuildPageContainer(new RebuildPageContainer(page))
    if (!rebuilt) console.error('[display] rebuild failed')
    return rebuilt
  }

  /** Forget what's on screen so the next setText() re-sends (e.g. after resume). */
  invalidate() {
    this.shown = undefined
  }

  /** In-place, flicker-free text update; no-op when unchanged. */
  setText(content: string): Promise<void> {
    if (this.shown === content) return Promise.resolve()
    this.shown = content
    const c = LAYOUT.hud
    const forget = () => {
      if (this.shown === content) this.shown = undefined // allow retry next tick
    }
    this.queue = this.queue
      .then(() => this.bridge.textContainerUpgrade(new TextContainerUpgrade({ containerID: c.id, containerName: c.name, content })))
      .then(ok => ok || forget())
      .catch(err => {
        console.error('[display] update error', err)
        forget()
      })
    return this.queue as Promise<void>
  }

  exit() {
    // Mode 1 = system exit-confirmation dialog (required from the root page).
    return this.bridge.shutDownPageContainer(1)
  }
}
