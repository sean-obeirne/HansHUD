// Cached remote resource with TTL, exponential backoff, a hard minimum
// interval (even for forced refreshes), and persistence in bridge storage.

export interface KeyValueStore {
  getLocalStorage(key: string): Promise<string>
  setLocalStorage(key: string, value: string): Promise<boolean>
}

export interface Policy {
  ttlMs: number
  /** First retry delay after an error; doubles per consecutive failure. */
  retryMs: number
  maxRetryMs: number
  /** Never hit the network more often than this, even when forced. */
  minIntervalMs: number
}

export interface Cached<T> {
  data: T
  fetchedAt: number
  /** What the data is for (e.g. "zezima|main"); a scope change discards it. */
  scope: string
}

export interface ResourceState<T> {
  value?: Cached<T>
  lastAttemptAt?: number
  failures: number
}

/** When the next network attempt is allowed (pure). */
export function nextAttemptAt(s: ResourceState<unknown>, p: Policy, force = false): number {
  const floor = s.lastAttemptAt === undefined ? 0 : s.lastAttemptAt + p.minIntervalMs
  if (force) return floor
  if (s.failures > 0 && s.lastAttemptAt !== undefined)
    return Math.max(floor, s.lastAttemptAt + Math.min(p.retryMs * 2 ** (s.failures - 1), p.maxRetryMs))
  return Math.max(floor, s.value ? s.value.fetchedAt + p.ttlMs : 0)
}

export class Resource<T> {
  state: ResourceState<T> = { failures: 0 }
  error?: unknown
  private inFlight = false
  private scope = ''
  private store: KeyValueStore
  private key: string
  readonly policy: Policy
  private fetcher: (signal: AbortSignal | undefined, scope: string) => Promise<T>
  private valid: (x: unknown) => boolean

  constructor(
    store: KeyValueStore,
    key: string,
    policy: Policy,
    fetcher: (signal: AbortSignal | undefined, scope: string) => Promise<T>,
    valid: (x: unknown) => boolean = x => x != null,
  ) {
    this.store = store
    this.key = key
    this.policy = policy
    this.fetcher = fetcher
    this.valid = valid
  }

  get value(): Cached<T> | undefined {
    return this.state.value
  }

  /** Change what this resource is for; drops data cached for another scope. */
  setScope(scope: string) {
    if (scope === this.scope) return
    this.scope = scope
    if (this.state.value?.scope !== scope) this.state = { failures: 0 }
    this.error = undefined
  }

  /** Store data obtained elsewhere (e.g. returned by a WOM update POST). */
  put(data: T, now: number) {
    if (!this.scope) return
    this.state = { value: { data, fetchedAt: now, scope: this.scope }, lastAttemptAt: now, failures: 0 }
    this.error = undefined
    void this.store.setLocalStorage(this.key, JSON.stringify(this.state.value)).catch(() => {})
  }

  async load(): Promise<void> {
    try {
      const raw = await this.store.getLocalStorage(this.key)
      const c = raw ? (JSON.parse(raw) as Cached<T>) : undefined
      if (c && c.scope === this.scope && Number.isFinite(c.fetchedAt) && this.valid(c.data)) this.state.value = c
    } catch {
      /* corrupt cache: ignore */
    }
  }

  due(now: number, force = false): boolean {
    return !this.inFlight && this.scope !== '' && now >= nextAttemptAt(this.state, this.policy, force)
  }

  /** Fetch if due. Resolves true when new data arrived. Never throws. */
  async refresh(now: number, signal?: AbortSignal, force = false): Promise<boolean> {
    if (!this.due(now, force)) return false
    this.inFlight = true
    this.state.lastAttemptAt = now
    const scope = this.scope
    try {
      const data = await this.fetcher(signal, scope)
      if (scope !== this.scope) return false // settings changed mid-flight
      this.state.value = { data, fetchedAt: Date.now(), scope }
      this.state.failures = 0
      this.error = undefined
      void this.store.setLocalStorage(this.key, JSON.stringify(this.state.value)).catch(() => {})
      return true
    } catch (err) {
      if (scope === this.scope && !signal?.aborted) {
        this.state.failures++
        this.error = err
      } else {
        this.state.lastAttemptAt = undefined // aborted by pause: retry on resume
      }
      return false
    } finally {
      this.inFlight = false
    }
  }
}
