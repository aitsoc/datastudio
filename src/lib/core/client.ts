import type {
  CompatibleLibrariesResponse,
  CroissantCrumbsResponse,
  HubCacheResponse,
  InfoResponse,
  IsValidResponse,
  OptInOutUrlsResponse,
  ParquetResponse,
  Query,
  RowsResponse,
  SizeResponse,
  SortDirection,
  SplitsResponse,
  StatisticsResponse,
} from './types'

/** official API serves at most 100 rows per page */
export const PAGE_SIZE = 100

export class ViewerError extends Error {
  constructor(public status: number, message: string, public body?: unknown) {
    super(message)
    this.name = 'ViewerError'
  }
}

export interface ClientOptions {
  /** dataset-viewer base URL, e.g. https://datasets-server.huggingface.co or a same-origin proxy `/viewer-api` */
  endpoint: string
  /** HF access token for private datasets (sent as `Authorization: Bearer`) */
  token?: string
  /** inject `fetch`, e.g. for tests or auth wrapping */
  fetch?: typeof fetch
  /** retry count for 5xx / 429 / network errors (and the backend's transient 500/202 "still processing") */
  retries?: number
  /** extra headers merged into every request */
  headers?: Record<string, string>
}

type Params = Record<string, string | number | undefined>

/** `Retry-After` header (seconds or HTTP-date) → ms; undefined if absent/invalid */
function retryAfterMs(res: Response): number | undefined {
  const h = res.headers.get('retry-after')
  if (!h) return undefined
  const secs = Number(h)
  if (Number.isFinite(secs)) return Math.max(0, secs * 1000)
  const at = Date.parse(h)
  return Number.isFinite(at) ? Math.max(0, at - Date.now()) : undefined
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

/**
 * Thin client for the official `huggingface/dataset-viewer` backend.
 *
 * All official dataset-viewer endpoints are supported:
 *   /is-valid, /splits, /first-rows, /rows, /search, /filter,
 *   /parquet, /statistics, /info, /size, /croissant-crumbs,
 *   /compatible-libraries, /hub-cache, /opt-in-out-urls
 *
 * - inflight dedupe: concurrent calls for the same URL share one request
 * - memoized metadata GETs (all endpoints above except /rows, /search, /filter)
 * - exponential backoff with jitter; honors `Retry-After`; 4xx (except 429) never retried
 * - caller `signal` only abandons *waiting*; the shared request keeps running
 */
export class ViewerClient {
  private inflight = new Map<string, Promise<unknown>>()
  private memo = new Map<string, Promise<unknown>>()
  private f: typeof fetch
  private retries: number

  constructor(private opts: ClientOptions) {
    this.f = opts.fetch ?? ((...a) => fetch(...a))
    this.retries = opts.retries ?? 2
  }

  get endpoint(): string {
    return this.opts.endpoint.replace(/\/$/, '')
  }

  private url(path: string, params: Params): string {
    const u = new URLSearchParams()
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') u.set(k, String(v))
    return `${this.endpoint}${path}?${u}`
  }

  private async request<T>(url: string, signal?: AbortSignal): Promise<T> {
    let attempt = 0
    for (;;) {
      let retryAfter: number | undefined
      try {
        signal?.throwIfAborted()
        const headers: Record<string, string> = { ...this.opts.headers }
        if (this.opts.token) headers.Authorization = `Bearer ${this.opts.token}`
        const res = await this.f(url, { headers, signal })
        if (res.ok) return (await res.json()) as T
        let body: unknown
        try { body = await res.json() } catch { /* ignore non-JSON error bodies */ }
        const rawMsg = (body as { error?: string } | undefined)?.error ?? `HTTP ${res.status}`
        // SECURITY: redact token from error messages to prevent leakage in logs/callbacks
        const msg = this.opts.token ? rawMsg.replace(this.opts.token, '[REDACTED]') : rawMsg
        // 4xx (except 429) is deterministic — never retry
        if (res.status >= 400 && res.status < 500 && res.status !== 429) throw new ViewerError(res.status, msg, body)
        retryAfter = retryAfterMs(res)
        throw new ViewerError(res.status, msg, body)
      } catch (e) {
        // AbortError is never retried — the caller deliberately cancelled
        if (e instanceof DOMException && e.name === 'AbortError') throw e
        if (e instanceof ViewerError) {
          const retriable = e.status >= 500 || e.status === 429
          if (!retriable || attempt >= this.retries) throw e
        } else {
          // Network/non-ViewerError: redact token from message if present
          if (attempt >= this.retries) {
            if (this.opts.token && e instanceof Error) {
              e.message = e.message.replace(this.opts.token, '[REDACTED]')
            }
            throw e
          }
        }
        await sleep(retryAfter ?? 300 * 2 ** attempt + Math.random() * 100)
        attempt++
      }
    }
  }

  private get<T>(path: string, params: Params, { memo = false, signal }: { memo?: boolean; signal?: AbortSignal } = {}): Promise<T> {
    const url = this.url(path, params)
    const store = memo ? this.memo : this.inflight
    const hit = store.get(url)
    if (hit) return signal ? ViewerClient.race(hit as Promise<T>, signal) : hit as Promise<T>
    const p = this.request<T>(url, signal).finally(() => { if (!memo) this.inflight.delete(url) })
    if (memo) {
      p.catch(() => this.memo.delete(url))
      store.set(url, p)
      // Cap memo at 50 entries; evict the oldest (insertion-order first)
      if (this.memo.size > 50) {
        const firstKey = this.memo.keys().next().value
        if (firstKey) this.memo.delete(firstKey)
      }
      return p
    }
    store.set(url, p)
    return p
  }

  /** Clear the memo and inflight caches (useful when switching datasets in controlled mode). */
  clearMemo(): void {
    this.memo.clear()
    this.inflight.clear()
  }

  /** let callers abandon waiting via `signal` without cancelling the shared request */
  static race<T>(p: Promise<T>, signal?: AbortSignal): Promise<T> {
    if (!signal) return p
    if (signal.aborted) return Promise.reject(new DOMException('Aborted', 'AbortError'))
    return new Promise<T>((resolve, reject) => {
      const onAbort = () => reject(new DOMException('Aborted', 'AbortError'))
      signal.addEventListener('abort', onAbort, { once: true })
      p.then(
        v => { signal.removeEventListener('abort', onAbort); resolve(v) },
        e => { signal.removeEventListener('abort', onAbort); reject(e) },
      )
    })
  }

  // ── metadata endpoints (all memoized) ────────────────────────────────────────

  /** `/is-valid` — which features this dataset supports */
  isValid(dataset: string) {
    return this.get<IsValidResponse>('/is-valid', { dataset }, { memo: true })
  }

  /** `/splits` — all (config, split) pairs */
  splits(dataset: string) {
    return this.get<SplitsResponse>('/splits', { dataset }, { memo: true })
  }

  /**
   * `/parquet` — Parquet export shards.
   * When called without `split`, returns all shards for the config (used by the SQL console
   * for cross-split queries with `union_by_name`).
   * When called with `split`, returns only that split's shards.
   */
  parquet(dataset: string, config: string, split?: string) {
    return this.get<ParquetResponse>('/parquet', { dataset, config, split }, { memo: true })
  }

  /** `/statistics` — per-column distribution over the whole split */
  statistics(dataset: string, config: string, split: string) {
    return this.get<StatisticsResponse>('/statistics', { dataset, config, split }, { memo: true })
  }

  /** Fetch a single row by its original row_idx (length=1 avoids sharing response size with 99 other rows) */
  row(dataset: string, config: string, split: string, rowIdx: number) {
    return this.get<RowsResponse>('/rows', { dataset, config, split, offset: rowIdx, length: 1 })
  }

  /** `/info` */
  info(dataset: string, config?: string) {
    return this.get<InfoResponse>('/info', { dataset, config }, { memo: true })
  }

  /** `/size` */
  size(dataset: string, config?: string, split?: string) {
    return this.get<SizeResponse>('/size', { dataset, config, split }, { memo: true })
  }

  /**
   * `/croissant-crumbs` — JSON-LD schema.org Dataset metadata (Croissant ML spec).
   * The official endpoint name is `/croissant-crumbs` (not `/croissant`).
   * Pass `full=false` to get a truncated version without feature RecordSets.
   */
  croissantCrumbs(dataset: string, full = true) {
    return this.get<CroissantCrumbsResponse>('/croissant-crumbs', { dataset, full: full ? 'true' : 'false' }, { memo: true })
  }

  /** @deprecated Use croissantCrumbs() — endpoint was renamed from /croissant to /croissant-crumbs */
  croissant(dataset: string) {
    return this.croissantCrumbs(dataset)
  }

  /** `/compatible-libraries` — loading code snippets for datasets, pandas, polars, etc. */
  compatibleLibraries(dataset: string) {
    return this.get<CompatibleLibrariesResponse>('/compatible-libraries', { dataset }, { memo: true })
  }

  /**
   * `/hub-cache` — Hub-side metadata (preview/viewer availability, tags).
   * Useful for showing whether a dataset has been indexed by the backend.
   */
  hubCache(dataset: string) {
    return this.get<HubCacheResponse>('/hub-cache', { dataset }, { memo: true })
  }

  /**
   * `/opt-in-out-urls` — LAION-style opt-in/opt-out URL scan results.
   * Only available for a small set of datasets.
   */
  optInOutUrls(dataset: string, config?: string, split?: string) {
    return this.get<OptInOutUrlsResponse>('/opt-in-out-urls', { dataset, config, split }, { memo: true })
  }

  // ── row data endpoints (not memoized; paged) ─────────────────────────────────

  /**
   * Fetch one page of rows. Endpoint chosen automatically:
   *   search → `/search`; `where` or `sort` → `/filter`; page 0 → `/first-rows`; else `/rows`.
   * `/first-rows` for page 0 hits precomputed CDN caches. Page size is fixed at {@link PAGE_SIZE}.
   */
  rows(args: { dataset: string; config: string; split: string; page: number; query: Query; signal?: AbortSignal }): Promise<RowsResponse> {
    const { dataset, config, split, page, query, signal } = args
    const offset = page * PAGE_SIZE
    const base = { dataset, config, split }
    const opts = { signal }
    if (query.search) {
      return this.get('/search', { ...base, query: query.search, offset, length: PAGE_SIZE }, opts)
    }
    if (query.where || query.sort) {
      return this.get('/filter', {
        ...base,
        where: query.where || undefined,
        orderby: query.sort ? orderByClause(query.sort.column, query.sort.direction) : undefined,
        offset,
        length: PAGE_SIZE,
      }, opts)
    }
    if (page === 0) return this.get('/first-rows', base, opts)
    return this.get('/rows', { ...base, offset, length: PAGE_SIZE }, opts)
  }
}

/** quote a column identifier per SQL rules; embedded double quotes are doubled */
export function quoteIdent(name: string): string {
  return `"${name.replaceAll('"', '""')}"`
}

/** quote a string literal; embedded single quotes are doubled */
export function quoteString(s: string): string {
  return `'${s.replaceAll("'", "''")}'`
}

/** `/filter` `orderby` clause */
export function orderByClause(column: string, dir: SortDirection): string {
  return `${quoteIdent(column)}${dir === 'descending' ? ' DESC' : ''}`
}
