import type { KeyValueStore } from '../providers/cache.ts'
import type { SlayerTask } from '../providers/slayer.ts'
import { normalizeSettings, type Settings } from './model.ts'

const KEYS = { settings: 'rb.settings.v1', slayer: 'rb.slayer.v1', page: 'rb.page.v1' } as const

export interface AppData {
  settings: Settings
  slayer?: SlayerTask
  /** Id of the page last shown on the glasses. */
  page?: string
}

type Part = keyof AppData

const validSlayer = (s: any): s is SlayerTask =>
  s && typeof s.task === 'string' && Number.isInteger(s.total) && Number.isInteger(s.left) && Array.isArray(s.taps)

/**
 * Shared state for the HUD (glasses taps) and the settings page (phone),
 * which live in the same WebView. Every change is persisted immediately,
 * writes are serialized, and listeners are told which part changed.
 */
export class AppStore {
  data: AppData = { settings: normalizeSettings({}) }
  private kv: KeyValueStore
  private listeners: ((part: Part) => void)[] = []
  private writes: Promise<unknown> = Promise.resolve()

  constructor(kv: KeyValueStore) {
    this.kv = kv
  }

  async load() {
    const get = async (k: string) => {
      try {
        const raw = await this.kv.getLocalStorage(k)
        return raw ? JSON.parse(raw) : undefined
      } catch {
        return undefined
      }
    }
    const [settings, slayer, page] = await Promise.all(Object.values(KEYS).map(get))
    this.data = {
      settings: normalizeSettings(settings),
      slayer: validSlayer(slayer) ? slayer : undefined,
      page: typeof page === 'string' ? page : undefined,
    }
  }

  onChange(fn: (part: Part) => void) {
    this.listeners.push(fn)
  }

  set<K extends Part>(part: K, value: AppData[K]) {
    this.data = { ...this.data, [part]: value }
    const json = JSON.stringify(value ?? null)
    this.writes = this.writes.then(() => this.kv.setLocalStorage(KEYS[part], json)).catch(err => console.warn('[store] write failed', err))
    for (const l of this.listeners) l(part)
  }

  update(fn: (s: Settings) => Settings) {
    this.set('settings', normalizeSettings(fn(this.data.settings)))
  }
}
