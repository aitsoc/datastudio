import { PAGE_SIZE, ViewerClient } from './client'
import type { Feature, Query, RowsResponse, ViewerRow } from './types'

export interface Target {
  dataset: string
  config: string
  split: string
}

/** Cell value truncated by the backend; rendered with a badge. `partial` holds the served prefix. */
export class TruncatedCell {
  constructor(public readonly partial: unknown, public readonly column: string, public readonly rowIdx: number) {}
  toString(): string {
    return typeof this.partial === 'string' ? this.partial : JSON.stringify(this.partial)
  }
}

export interface LoadedPage {
  page: number
  rows: ViewerRow[]
  features: Feature[]
  total: number
  partial: boolean
}

/**
 * Whether a column can be sorted server-side.
 *
 * Rules matching the official HF dataset-viewer backend:
 *   - ClassLabel: sortable
 *   - Value scalars (numeric, string, bool): sortable
 *   - Value datetime: NOT sortable (official HF disables sorting on datetime)
 *   - Value binary / large_binary: NOT sortable
 *   - Everything else (Sequence, Image, Audio, nested, ...): NOT sortable
 */
export function isSortable(type: unknown): boolean {
  if (!type || typeof type !== 'object' || Array.isArray(type)) return false
  const t = type as { _type?: string; dtype?: string }
  if (t._type === 'ClassLabel') return true
  if (t._type === 'Value') {
    const d = t.dtype ?? ''
    // Explicitly exclude non-sortable value dtypes
    if (d === 'binary' || d === 'large_binary') return false
    // datetime columns are NOT sortable on the official HF UI
    if (d.startsWith('timestamp') || d === 'date32' || d === 'date64' || d === 'time32' || d === 'time64' || d.startsWith('duration')) return false
    return true
  }
  return false
}

interface Cached {
  rows: ViewerRow[]
  res: RowsResponse
}

/**
 * One (dataset, config, split, query) → one QuerySource. Framework-agnostic.
 *   - page cache + inflight dedupe: every page requested at most once at a time
 *   - adjacent-page prefetch (guarded against pageCount=0 and negative pages)
 *   - per-source LRU (default 64 pages): corrected eviction using sorted keys
 *   - exposes `total` / `features` / `partial`
 */
export class QuerySource {
  /** inflight + completed page cache; keyed by page number */
  private pages = new Map<number, Promise<Cached>>()
  /** completed pages only; used for LRU eviction */
  private done = new Map<number, Cached>()

  private abortController = new AbortController()

  features: Feature[] = []
  total = 0
  partial = false

  constructor(
    readonly client: ViewerClient,
    readonly target: Target,
    readonly query: Query,
    private maxPages = 64,
  ) {}

  /** Abort all in-flight requests for this source (called when it is evicted from the LRU). */
  abort(): void {
    this.abortController.abort()
  }

  get pageCount(): number {
    return this.total > 0 ? Math.ceil(this.total / PAGE_SIZE) : 0
  }

  private loadPage(page: number): Promise<Cached> {
    let p = this.pages.get(page)
    if (!p) {
      p = this.client.rows({ ...this.target, page, query: this.query, signal: this.abortController.signal }).then(res => {
        if (!this.features.length) this.features = res.features
        this.total = res.num_rows_total
        this.partial = !!res.partial
        const loaded: Cached = { rows: res.rows, res }
        this.done.set(page, loaded)
        this.evict(page)
        return loaded
      })
      p.catch(() => this.pages.delete(page)) // failures are retryable
      this.pages.set(page, p)
    }
    return p
  }

  /**
   * LRU eviction: keep the `maxPages` pages closest to `center`.
   * Uses Array.from to snapshot Map keys so iteration order doesn't matter;
   * sorts by distance then evicts the farthest ones.
   */
  private evict(center: number): void {
    if (this.done.size <= this.maxPages) return
    // Sort all done keys by distance from center, farthest first
    const sorted = Array.from(this.done.keys()).sort(
      (a, b) => Math.abs(b - center) - Math.abs(a - center),
    )
    // Evict everything beyond maxPages
    const toEvict = sorted.slice(0, this.done.size - this.maxPages)
    for (const k of toEvict) {
      this.done.delete(k)
      this.pages.delete(k)
    }
  }

  /**
   * Prefetch a page. Guards against:
   *   - negative page numbers
   *   - pages beyond the last known page (once total is known)
   *   - duplicate in-flight requests (loadPage deduplicates)
   */
  prefetch(page: number): void {
    if (page < 0) return
    // Once total is known, skip pages that are definitely out of range
    if (this.total > 0 && page >= this.pageCount) return
    void this.loadPage(page).catch(() => {})
  }

  /** Get a page; prefetch adjacent pages. `signal` abandons waiting only. */
  async page(page: number, signal?: AbortSignal): Promise<LoadedPage> {
    // Combine the caller's signal with this source's own abort signal
    const combined: AbortSignal | undefined = signal ? (() => {
      const ac = new AbortController()
      signal.addEventListener('abort', () => ac.abort(signal.reason), { once: true })
      this.abortController.signal.addEventListener('abort', () => ac.abort(this.abortController.signal.reason), { once: true })
      return ac.signal
    })() : this.abortController.signal
    const p = await ViewerClient.race(this.loadPage(page), combined)
    this.prefetch(page + 1)
    this.prefetch(page - 1)
    return { page, rows: p.rows, features: this.features, total: this.total, partial: this.partial }
  }
}

/** Is a cell value wrapped as truncated? */
export function isTruncated(v: unknown): v is TruncatedCell {
  return v instanceof TruncatedCell
}
