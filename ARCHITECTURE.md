# Architecture

## Overall data flow

```
User interaction (DataStudio.svelte)
         │
         ├─ config/split change ──────────────────────► ViewerClient
         │                                                    │
         │                                              ┌─────┴──────────────────────────┐
         │                                              │  /is-valid  (memo)              │
         │                                              │  /splits    (memo)              │
         │                                              │  /statistics(memo)              │
         │                                              │  /parquet   (memo)              │
         │                                              │  /info      (memo)              │
         │                                              │  /size      (memo)              │
         │                                              └─────────────────────────────────┘
         │
         ├─ page / search / filter / sort ─────────────► QuerySource
         │                                                    │
         │                                     ┌──────────────┤  LRU-64 page cache
         │                                     │              │  inflight dedupe
         │                                     │              │  adjacent-page prefetch
         │                                     │              │
         │                                     ▼              ▼
         │                             /first-rows (page 0) / /rows / /search / /filter
         │
         ├─ row double-click ──────────────────────────► st.row → RowDetail
         │       │                                            │
         │       └─ row not in loaded page ─────────────► /rows?offset=N&length=1
         │
         └─ SQL tab ──────────────────────────────────► SqlConsole (lazy import)
                                                              │
                                                         /parquet (memo)
                                                              │
                                                      SqlEngine.run(query)
                                                      ┌───────┴──────────┐
                                                      │  DuckDB-WASM     │
                                                      │  (default)       │
                                                      │  squirreling +   │
                                                      │  hyparquet (opt) │
                                                      └──────────────────┘
```

---

## API client layer

**File:** `src/lib/core/client.ts`

`ViewerClient` is a plain TypeScript class that wraps `fetch`. Two maps drive caching:

**`inflight` (request deduplication)**
Any two callers requesting the same URL concurrently share one `Promise`. The entry is deleted when the promise settles (whether success or failure). This prevents duplicate requests when, for example, `QuerySource` triggers a prefetch of a page that is simultaneously being fetched for rendering.

**`memo` (memoized metadata)**
Endpoints that do not change per-call — `/is-valid`, `/splits`, `/parquet`, `/statistics`, `/info`, `/size`, `/croissant` — are marked `{ memo: true }`. Their responses are stored permanently in `memo` after the first successful response. Failures are not cached: they are removed from `memo` immediately so the next caller retries.

**Retry strategy**
- 4xx responses (except 429) are `ViewerError` with no retry — they indicate a client error.
- 5xx, 429, and network errors are retried up to `retries` times (default 2).
- Backoff: `300ms × 2^attempt + jitter(0–100ms)`.
- `Retry-After` header is honored when present (seconds or HTTP-date).

**Abort without kill**
`ViewerClient.race(promise, signal)` lets a caller abandon waiting without cancelling the shared request. This is used by `QuerySource.page()` so that navigating away from a page (triggering an abort) does not kill prefetch requests that benefit other callers.

**Endpoint selection in `rows()`**
| Condition | Endpoint used |
|---|---|
| `query.search` is non-empty | `/search?query=…` |
| `query.where` or `query.sort` is set | `/filter?where=…&orderby=…` |
| `page === 0` and no search/filter/sort | `/first-rows` (CDN precomputed) |
| else | `/rows?offset=…&length=100` |

---

## QuerySource: pagination, prefetch, LRU page cache

**File:** `src/lib/core/source.ts`

One `QuerySource` instance corresponds to one `(dataset, config, split, query)` tuple. `DataStudio` maintains a component-level LRU of 6 `QuerySource` instances (keyed by `JSON.stringify([target, query])`), enabling instant revisit of recent (dataset, query) combinations.

Within a `QuerySource`, two maps collaborate:

- `pages: Map<number, Promise<Cached>>` — in-flight fetches (not yet settled)
- `done: Map<number, Cached>` — settled page results (the LRU cache)

**`loadPage(page)`** checks `pages` first (dedupe), then issues a `ViewerClient.rows()` call. On success the result is stored in `done` and `evict()` is called. On failure the entry is removed from `pages` so the next caller retries.

**`evict(center)`** keeps the `maxPages` (default 64) pages closest to `center` in `done`, removing the farthest pages. `pages` entries for evicted pages are also removed.

**`page(n, signal?)`** calls `loadPage(n)` via `ViewerClient.race()` for abort support, then immediately calls `prefetch(n+1)` and `prefetch(n-1)`. Prefetch failures are swallowed.

**`isSortable(type)`** returns `true` for `Value` scalars (all dtypes except `binary` / `large_binary`) and `ClassLabel`. Sequence, List, Image, Audio, Video, nested objects, and arrays are not sortable via the server.

---

## Studio state machine

**File:** `src/lib/core/state.ts`

`StudioState` is a plain object:

```ts
interface StudioState {
  config?: string      // active subset
  split?: string       // active split
  page: number         // 0-based
  row?: number         // selected row_idx (detail panel + shareable link)
  query: {
    search: string
    where: string
    sort?: { column: string; direction: 'ascending' | 'descending' }
  }
  mode: 'table' | 'sql'
  sql?: string         // SQL text
}
```

`createStudioState()` wraps a Svelte `writable` store. All mutations go through `store.update()` or `store.set()`, which fire `onStateChange` and call `writeUrl` / `history.replaceState` when `syncUrl` is enabled.

**URL sync (`syncUrl: true`)**
- On every state change: `writeUrl(state)` serializes to query params; `history.replaceState` updates the URL without a navigation.
- On `popstate` (back/forward): `readUrl(location.search)` is merged back into the store.

**Controlled vs. uncontrolled mode**
- Uncontrolled: the store owns state. The parent receives updates via `onStateChange`.
- Controlled: the parent passes `state` prop. `DataStudio` has `$effect(() => { if (controlledState) studio.set(controlledState) })` to keep the store in sync.

---

## SQL engine abstraction

**File:** `src/lib/core/sqlEngine.ts`

The `SqlEngine` interface is intentionally minimal:

```ts
interface SqlEngine {
  run(query: string, opts?: { signal?: AbortSignal; maxRows?: number }): Promise<SqlResult>
}
```

The table name inside queries is always `data`. `SqlConsole` calls `run(sql)` and handles the `SqlResult`.

**Default engine: DuckDB-WASM (`src/lib/core/duckdb.ts`)**
- Loaded lazily via `import('@duckdb/duckdb-wasm')` on first query.
- One `AsyncDuckDB` singleton per browser tab; subsequent `createDuckDbEngine()` calls for different shards reconnect to the same instance.
- Parquet shards are registered with `registerFileURL` (HTTP range reads). Falls back to `registerFileBuffer` (full download) on CORS/protocol errors.
- All shards are unioned via `CREATE VIEW data AS SELECT * FROM read_parquet([...], union_by_name=true)`.
- WASM bundle defaults to jsDelivr CDN; override via `DuckDbEngineOptions.bundle`.

**Alternative engine: squirreling + hyparquet (`src/lib/core/sql.ts`)**
- `~13 KB` gzip; no WASM.
- `parquetSource(files)` opens each shard, reads Parquet metadata, and returns a `ScannableDataSource`.
- `squirrelingEngine(source)` wraps it as a `SqlEngine`.
- Streams row groups; reads only projected columns; uses HTTP Range.
- Loaded from the `hf-data-studio/sql` export condition; not in the default bundle.

**Factory pattern**
Passing a `SqlEngineFactory` to `DataStudio` via the `sqlEngine` prop gives full control. `SqlConsole` calls the factory with `{ client, target, parquetFiles }` on first query and caches the result per target.

---

## Component hierarchy and data flow

```
DataStudio                  (owns all state + API calls)
  │
  ├── toolbar
  │     ├── <tabs>          (mode toggle: table / sql)
  │     ├── <select>        (config/split selectors)
  │     ├── <input search>  (300ms debounced)
  │     └── <input where>   (Enter key submits)
  │
  ├── DatasetInfo           (optional; /size + /info; SSR-safe)
  │
  ├── [table mode]
  │     ├── DataTable
  │     │     ├── FeatureTypeBadge   (one per column)
  │     │     ├── Histogram          (one per column with stats)
  │     │     └── CellView           (one per cell)
  │     └── pager
  │
  ├── [sql mode]
  │     ├── parquetPending note     (role="status")
  │     ├── parquetFailed error     (role="alert")
  │     └── SqlConsole              (lazy-loaded on first sql tab click)
  │           └── result table (CellView-free; plain text via cellToString)
  │
  └── RowDetail             (absolute overlay; shown when st.row !== undefined)
        └── CellView (expanded=true)
```

**Props flow downward, callbacks upward.** `DataStudio` holds the single source of truth for `StudioState`. Subcomponents receive slices of that state as props and invoke callbacks (`onSort`, `onColumnFilter`, `onRowDetail`) to request state mutations. `DataStudio` performs the mutation through `studio.update()`.

**Statistics** are fetched independently of rows. `DataStudio` passes `statByCol: Map<string, ColumnStatistics>` down to `DataTable`, which passes individual `stat` entries to `Histogram`. The table renders immediately on row data; histograms fill in asynchronously as stats arrive.

---

## Performance guarantees

| Guarantee | Mechanism |
|---|---|
| ≤ 100 rows rendered at once | `PAGE_SIZE = 100`; `QuerySource.page()` returns exactly one page |
| First page from CDN | `/first-rows` endpoint (no auth required, precomputed) |
| Adjacent pages ready on navigation | `prefetch(page±1)` called after every `page()` |
| Recent (target, query) instant-return | LRU-6 `QuerySource` cache in `DataStudio` |
| Per-query LRU-64 page cache | `QuerySource.done` map, evict by distance |
| Inflight deduplication | `ViewerClient.inflight` map |
| Stats never block render | Fetched in parallel; failures are silent |
| SQL engine not loaded until needed | `SqlConsole` dynamically imported on first SQL tab click |
| DuckDB-WASM not loaded until query runs | `createDuckDbEngine()` deferred to `SqlConsole.run()` |
| SQL results bounded | 10,000 row cap in both DuckDB and squirreling engines |
| Images loaded lazily | `loading="lazy"` + `decoding="async"` on `<img>` |

---

## Backend contract

All requests go to `{endpoint}/{path}?{params}`. All endpoints accept `dataset`, `config`, `split` (as applicable) and an optional `Authorization: Bearer <token>` header.

| Endpoint | Called when | Memoized |
|---|---|---|
| `/is-valid` | Dataset or endpoint changes | ✓ |
| `/splits` | Dataset or endpoint changes | ✓ |
| `/first-rows` | Page 0 with no search/filter/sort | ✓ (via memo) |
| `/rows` | Any page > 0, or when fetching a single row | — |
| `/search` | `query.search` is non-empty | — |
| `/filter` | `query.where` or `query.sort` is set | — |
| `/statistics` | On target change, when `feats.stats` is true | ✓ |
| `/parquet` | On target change (eagerly), and when SQL tab is opened | ✓ |
| `/info` | When `DatasetInfo` mounts (via `onMount`) | ✓ |
| `/size` | When `DatasetInfo` mounts (via `onMount`) | ✓ |
| `/croissant` | On demand via `client.croissant(dataset)` | ✓ |

**`/filter` parameter details:**
- `where`: SQL-ish predicate (supported operators: `= <> != < > <= >= AND OR NOT LIKE ILIKE GLOB SIMILAR TO ~`; quoted identifiers; scalar functions `len/length/lower/replace/upper`; literal `null`, `true`, `false`)
- `orderby`: `"column" [DESC]` (from `orderByClause()`)
- `offset`, `length`: always `PAGE_SIZE` (100)

**Retry and abort:**
- Errors are classified at the `ViewerClient` level: 4xx (not 429) → `ViewerError`, not retried. Everything else → retry up to `retries` times.
- Callers pass `AbortController.signal` to `QuerySource.page()`. The signal abandons waiting (via `ViewerClient.race`) but does not cancel in-flight network requests.
- SQL queries pass a signal to `SqlEngine.run()`. DuckDB-WASM does not support mid-query cancellation, so the signal is checked before the query starts and after. The squirreling engine checks the signal between row groups.

---

## Known limitations and future work

**Limitations:**
- DuckDB-WASM requires cross-origin isolation (`COOP: same-origin` + `COEP: require-corp`) when using the multi-threaded bundle. The single-threaded bundle (selected automatically by `selectBundle`) works without these headers.
- The `/filter` `where` parser on the backend does not support all SQL predicates. Complex nested field access (e.g. `"col.subfield"`) may not work on all dataset types.
- Server-side sorting is restricted to scalar `Value` and `ClassLabel` columns. `Sequence`, `List`, nested structs, `Image`, `Audio`, and `Video` columns are not sortable.
- The `DatasetInfo` component shows data only after mount (not SSR-rendered) to avoid hydration mismatches.
- SQL result client-side sort (in `SqlConsole`) is in-memory and limited to the already-fetched 10,000 rows.

**Potential future work:**
- Virtual scrolling within a page for datasets with very wide rows.
- Streaming `/rows` as a ReadableStream to reduce time-to-first-row on slow connections.
- Keyboard-accessible row selection (not just double-click) in `DataTable`.
- Inline Parquet export of the current filtered/sorted table view (not just SQL results).
- Support for private dataset tokens in the URL-sync shareable link.
