# Components and Core Modules

Reference documentation for every Svelte component and core TypeScript module in `hf-data-studio`.

---

## Svelte Components

### `DataStudio`

**File:** `src/lib/components/DataStudio.svelte`

**Purpose:** Root component. Orchestrates all subcomponents, owns the `StudioState`, manages all API calls (metadata, rows, statistics, parquet), and handles keyboard navigation.

#### Props

| Prop | Type | Default | Description |
|---|---|---|---|
| `endpoint` | `string` | **required** | Base URL for the datasets-server API, e.g. `https://datasets-server.huggingface.co` |
| `dataset` | `string` | **required** | `"namespace/name"` |
| `token` | `string` | `undefined` | HF access token; sent as `Authorization: Bearer` |
| `config` | `string` | `undefined` | Initial subset selection; falls back to the first config from `/splits` |
| `split` | `string` | `undefined` | Initial split selection; prefers `train`, then the first split in the config |
| `height` | `number \| string` | `640` | CSS height; a plain number is interpreted as `px` |
| `className` | `string` | `''` | Extra CSS class appended to `ds-root` |
| `features` | `DataStudioFeatures` | all `true`, `showInfo: false` | Per-feature toggle flags |
| `syncUrl` | `boolean` | `false` | Two-way URL sync via `history.replaceState` and `popstate` |
| `state` | `StudioState` | `undefined` | Controlled mode: when provided the component reflects this value |
| `onStateChange` | `(s: StudioState) => void` | `undefined` | Callback for every state change (required for controlled mode) |
| `labels` | `Partial<DataStudioLabels>` | English | Override any user-facing string |
| `sqlEngine` | `SqlEngine \| SqlEngineFactory` | DuckDB-WASM | Pluggable SQL engine |
| `onError` | `(e: unknown) => void` | `undefined` | Error callback |

`DataStudioFeatures` keys: `stats`, `search`, `filter`, `sql`, `partialNote`, `previewNote`, `showInfo` — all optional booleans.

#### Events / callbacks

- `onStateChange(s: StudioState)` — fires on every navigation, query, or mode change.
- `onError(e: unknown)` — fires on API errors (metadata load, row fetch, single-row fetch). Statistics failures are silent.

#### Internal state summary

- `valid: IsValidResponse` — cached `/is-valid` result
- `splits: SplitInfo[]` — all (config, split) pairs from `/splits`
- `source: QuerySource` — current query source (LRU 6; keyed by `[target, query]`)
- `loaded: LoadedPage` — most recently resolved page
- `stats: StatisticsResponse` — full statistics for the current split
- `parquetPending / parquetFailed` — Parquet conversion state shown above the SQL console
- `detailRow: ViewerRow` — row displayed in the detail panel; may come from the loaded page or a targeted `/rows?offset=N&length=1` fetch

#### Accessibility

- `ds-root` has `role="region"`, `aria-label={dataset}`, `tabindex="0"`
- Tabs are `role="tab"` with `aria-selected`
- Subset/split `<select>` elements carry `aria-label`
- Search and filter inputs carry `aria-label`
- Row count and error messages use `role="alert"` / `role="status"` where appropriate
- Keyboard: **Escape** closes the detail panel; **ArrowLeft/Right** navigates pages; **ArrowUp/Down** navigates rows in the detail panel (inputs/textarea/select are excluded from key handling)

#### Performance notes

- `QuerySource` LRU cache is capped at 6 entries; switching back to a recent `(dataset, config, split, query)` combination is instant.
- Statistics load in parallel, never blocking the first table render.
- The SQL console (`SqlConsole.svelte`) is lazy-loaded via `import()` only when the user clicks the SQL tab.
- Adjacent pages are prefetched by `QuerySource.page()` automatically.
- `/first-rows` is used for page 0 (CDN-cached); `/rows` for all other pages.

#### Example

```svelte
<script lang="ts">
  import { DataStudio } from 'hf-data-studio'
  import 'hf-data-studio/style.css'
</script>

<DataStudio
  endpoint="https://datasets-server.huggingface.co"
  dataset="cornell-movie-review-data/rotten_tomatoes"
  height="80vh"
  syncUrl
  features={{ showInfo: true }}
/>
```

---

### `DataTable`

**File:** `src/lib/components/DataTable.svelte`

**Purpose:** Renders the virtualized row table with sticky column headers, sort controls, feature-type badges, histograms, and row double-click to open the detail panel.

#### Props

| Prop | Type | Default | Description |
|---|---|---|---|
| `features` | `Feature[]` | **required** | Column descriptors |
| `rows` | `ViewerRow[]` | **required** | Up to 100 rows for the current page |
| `sort` | `Sort \| undefined` | `undefined` | Active server-side sort |
| `onSort` | `(column: string) => void` | **required** | Called when a sort button is clicked |
| `onRowDetail` | `(rowIdx: number) => void` | **required** | Called on row double-click |
| `statByCol` | `Map<string, ColumnStatistics>` | empty | Column statistics for histograms |
| `colFilters` | `Record<string, ColumnFilter>` | `{}` | Active bar-filter state per column |
| `onColumnFilter` | `(col: string, f: ColumnFilter \| undefined) => void` | **required** | Called on histogram bar click |
| `canSort` | `boolean` | `true` | Whether sort buttons are shown |
| `canFilter` | `boolean` | `true` | Whether histogram bars are clickable |
| `labels` | `DataStudioLabels` | `DEFAULT_LABELS` | i18n strings |

#### Accessibility

- `<table>` with `scope="col"` on every `<th>`
- `aria-sort` on each sortable column header (`ascending`, `descending`, or `none`)
- Sort buttons have `aria-label="Sort by {column}"`

#### Performance notes

- No virtual scrolling — renders at most `PAGE_SIZE` (100) rows per page; the scroll container is CSS overflow.
- `TruncatedCell` wrapping happens in `cellValue()`, not in the template, keeping the template clean.
- Histogram and badge components are rendered once per column, not per row.

#### Example

```svelte
<DataTable
  {features}
  {rows}
  {sort}
  onSort={(col) => updateSort(col)}
  onRowDetail={(idx) => openDetail(idx)}
  {statByCol}
/>
```

---

### `CellView`

**File:** `src/lib/components/CellView.svelte`

**Purpose:** Renders a single cell value for any HF `datasets` feature type. Handles null, truncated, image, audio, video, PDF, 3D mesh, array, ClassLabel, bool, number, nested (JSON), and text.

#### Props

| Prop | Type | Default | Description |
|---|---|---|---|
| `feature` | `Feature` | **required** | Column feature descriptor including `type` |
| `value` | `unknown` | **required** | Cell value (may be a `TruncatedCell` instance) |
| `expanded` | `boolean` | `false` | Full-size rendering in the detail panel |
| `labels` | `DataStudioLabels` | `DEFAULT_LABELS` | i18n strings |

#### Render map

| `CellKind` | Rendered as |
|---|---|
| `text` | Plain text string |
| `number` | `<span class="ds-num">` |
| `bool` | `<span class="ds-bool">` |
| `label` | Resolved name from `ClassLabel.names[value]` |
| `image` | `<img loading="lazy">` from `value.src ?? value.path` |
| `audio` | `<audio controls preload="none">` |
| `video` | `<video controls preload="none">` |
| `binary` | Static badge text |
| `array` | Shape badge + compact JSON |
| `pdf` | PDF badge with page count if available |
| `mesh` | 3D badge |
| `nested` | Compact JSON (expanded: pretty-printed) |
| `translation` | Compact JSON |
| `json` | `<code class="ds-json-block">` |
| null/undefined | Null badge |
| `TruncatedCell` | Truncated content + badge |

#### Performance notes

- `lazy` + `async` decoding on images.
- JSON is kept compact in table view (200-char default); only expanded in the detail panel.

---

### `Histogram`

**File:** `src/lib/components/Histogram.svelte`

**Purpose:** Renders an inline SVG bar chart in a column header showing the value distribution for one column. Bars are clickable to apply a `/filter` where-clause. Missing-value proportion is shown as a bottom bar.

#### Props

| Prop | Type | Default | Description |
|---|---|---|---|
| `stat` | `ColumnStatistics` | **required** | Column statistics from `/statistics` |
| `feature` | `Feature \| undefined` | `undefined` | Used to resolve ClassLabel names |
| `activeKey` | `string \| undefined` | `undefined` | Key of the currently active bar filter |
| `onFilter` | `(f: ColumnFilter \| undefined) => void` | **required** | Called on bar click; `undefined` deactivates |
| `labels` | `DataStudioLabels` | `DEFAULT_LABELS` | i18n strings |

#### Accessibility

- SVG has `role="img"` with `aria-label="{column} distribution"`
- Clickable bars have `role="button"` and `tabindex="0"`, respond to `Enter`/`Space` keyboard events
- Bar `<title>` provides `"{label}: {count}"` tooltip

#### Performance notes

- Renders nothing (empty div) when `toBars()` returns no data.
- SVG is a fixed 100×28 viewBox; display size is CSS-controlled.

---

### `RowDetail`

**File:** `src/lib/components/RowDetail.svelte`

**Purpose:** Slide-in detail panel showing all column values for a selected row. Uses `CellView` with `expanded={true}` for full-size rendering.

#### Props

| Prop | Type | Default | Description |
|---|---|---|---|
| `rowNumber` | `number` | **required** | The row's original `row_idx` |
| `values` | `readonly (readonly [string, unknown])[]` | **required** | Column name + value pairs |
| `features` | `Feature[]` | **required** | Column feature descriptors |
| `onClose` | `() => void` | **required** | Called when the ✕ button is clicked |
| `labels` | `DataStudioLabels` | `DEFAULT_LABELS` | i18n strings |

#### Accessibility

- `<aside>` with `aria-label={format(labels.rowTitle, { n: rowNumber })}`
- Close button has `aria-label={labels.close}`
- Sticky header stays visible while scrolling long content

#### Performance notes

- Large cells (JSON, long text) have `max-height: 320px` with overflow scroll to prevent layout blow-out.
- Full-size images are capped at `max-height: 280px`.

---

### `SqlConsole`

**File:** `src/lib/components/SqlConsole.svelte`

**Purpose:** SQL editor and result viewer. Lazily initializes the SQL engine (DuckDB-WASM or pluggable), runs queries, renders results in a sortable table, and provides CSV + Parquet download.

#### Props

| Prop | Type | Default | Description |
|---|---|---|---|
| `client` | `ViewerClient` | **required** | Used to fetch `/parquet` |
| `target` | `Target` | **required** | Current dataset/config/split |
| `columns` | `string[]` | `[]` | Column names for the query example buttons |
| `sql` | `string` | `DEFAULT_SQL` | Current SQL text (`$bindable`) |
| `onSqlChange` | `(s: string) => void` | `undefined` | Called on every SQL text change |
| `onError` | `(e: unknown) => void` | `undefined` | Called on engine / query errors |
| `engine` | `SqlEngine \| SqlEngineFactory` | DuckDB-WASM | Pluggable SQL engine |
| `labels` | `DataStudioLabels` | `DEFAULT_LABELS` | i18n strings |
| `studioState` | `StudioState \| undefined` | `undefined` | Used to generate shareable link |

#### Events / callbacks

- `onSqlChange(sql)` — fired on every edit.
- `onError(e)` — fired on engine init failure or query error.

#### Internal state

- `engineCache` — the resolved `SqlEngine` keyed by `dataset|config|split`; re-created on target change.
- `result: SqlResult` — the most recent successful query result.
- `sortCol / sortDir` — client-side sort on the result table (independent of server sort).
- `running` — true while a query is in flight.

#### Accessibility

- Textarea has `aria-label={labels.sqlAriaLabel}`
- Result table headers use `aria-sort`

#### Performance notes

- The engine is instantiated lazily on first query run, not on mount.
- DuckDB-WASM is a singleton; subsequent queries on the same target reuse the existing instance.
- Results are capped at 10,000 rows (configurable via the `SqlEngineFactory` / `DuckDbEngineOptions`).
- `AbortController` cancels in-flight queries when a new query is started.

#### Keyboard shortcuts

- **⌘/Ctrl+Enter** — run query
- **Tab** — indent 2 spaces; **Shift+Tab** — dedent

---

### `FeatureTypeBadge`

**File:** `src/lib/components/FeatureTypeBadge.svelte`

**Purpose:** Renders a compact color-coded type pill in the column header. Maps `FeatureType` to a display label and a CSS color class.

#### Props

| Prop | Type | Default | Description |
|---|---|---|---|
| `type` | `FeatureType` | **required** | HF feature type descriptor |
| `labels` | `DataStudioLabels` | `DEFAULT_LABELS` | i18n strings for badge text |

#### Color classes

| Class | Type group |
|---|---|
| `ds-ftbadge--value` | `Value` (indigo) |
| `ds-ftbadge--class` | `ClassLabel` (amber) |
| `ds-ftbadge--media` | `Image`, `Audio`, `Video` (green) |
| `ds-ftbadge--list` | `Sequence`, `List`, `LargeList` (blue) |
| `ds-ftbadge--translation` | `Translation`, `TranslationVariableLanguages` (purple) |
| `ds-ftbadge--array` | `Array2D`–`Array5D` (pink) |
| `ds-ftbadge--special` | `Pdf`, `Mesh` (slate) |
| `ds-ftbadge--struct` | plain object (struct), unknown (grey) |

#### Accessibility

- `<span>` with `aria-label={badgeText}` for screen readers.

---

### `DatasetInfo`

**File:** `src/lib/components/DatasetInfo.svelte`

**Purpose:** Collapsible info bar below the toolbar showing row counts, column counts, and Parquet sizes at split, config, and dataset granularity. Data comes from `/size` and `/info`.

#### Props

| Prop | Type | Default | Description |
|---|---|---|---|
| `dataset` | `string` | **required** | Dataset identifier |
| `config` | `string` | **required** | Active config |
| `split` | `string` | `**required**` | Active split |
| `client` | `ViewerClient` | **required** | Used to call `/size` and `/info` |
| `labels` | `DataStudioLabels` | `DEFAULT_LABELS` | i18n strings (`infoTitle`, `sizeTitle`) |

#### Accessibility

- Toggle button has `aria-expanded`
- Expanded panel has `role="region"` with `aria-label`

#### Performance notes

- **SSR-safe**: fetches only inside `onMount()`, never on the server.
- Fetches `/size` and `/info` in parallel via `Promise.all`; individual failures are caught and silently ignored.
- If both calls fail or return no data, the component renders nothing (hidden by default).
- Shows a `partial` badge when `size.partial` or `info.partial` is `true`.
- The `humanBytes()` helper formats bytes as B / KB / MB / GB.

#### Example

```svelte
<DatasetInfo
  dataset="cornell-movie-review-data/rotten_tomatoes"
  config="default"
  split="train"
  {client}
  {labels}
/>
```

---

## Core Modules

### `client` — `src/lib/core/client.ts`

**Purpose:** Thin HTTP client for the `datasets-server` REST API. Provides inflight deduplication, memoized metadata requests, exponential backoff with jitter, and `Retry-After` support.

#### Main exports

```ts
class ViewerClient {
  constructor(opts: ClientOptions)
  get endpoint(): string

  // metadata (memoized)
  isValid(dataset: string): Promise<IsValidResponse>
  splits(dataset: string): Promise<SplitsResponse>
  parquet(dataset, config, split): Promise<ParquetResponse>
  statistics(dataset, config, split): Promise<StatisticsResponse>
  info(dataset, config?): Promise<InfoResponse>
  size(dataset, config?, split?): Promise<SizeResponse>
  croissant(dataset): Promise<CroissantResponse>

  // data (not memoized)
  rows(args: { dataset, config, split, page, query }): Promise<RowsResponse>
  row(dataset, config, split, rowIdx): Promise<RowsResponse>

  static race<T>(p: Promise<T>, signal?: AbortSignal): Promise<T>
}

class ViewerError extends Error {
  status: number
  body?: unknown
}

const PAGE_SIZE = 100

function quoteIdent(name: string): string
function quoteString(s: string): string
function orderByClause(column: string, dir: SortDirection): string
```

**Caching strategy:**
- `inflight` map: concurrent requests for the same URL share one `Promise`. The entry is removed on settle.
- `memo` map: metadata endpoints (`{ memo: true }`) are cached indefinitely after the first successful response. Failed memos are removed immediately so the next caller retries.
- 4xx errors (except 429) are not retried. 5xx, 429, and network errors are retried up to `retries` times (default 2) with exponential backoff.

**`static race()`**: lets a caller abandon waiting for a response without cancelling the shared inflight request. Used by `QuerySource` so abort signals don't kill prefetch requests.

---

### `source` — `src/lib/core/source.ts`

**Purpose:** `QuerySource` manages fetching pages for one `(dataset, config, split, query)` combination. Maintains a per-instance LRU page cache and triggers adjacent-page prefetch.

#### Main exports

```ts
class QuerySource {
  constructor(client: ViewerClient, target: Target, query: Query, maxPages?: number)
  features: Feature[]
  total: number
  partial: boolean
  get pageCount(): number
  page(page: number, signal?: AbortSignal): Promise<LoadedPage>
  prefetch(page: number): void
}

class TruncatedCell {
  constructor(partial: unknown, column: string, rowIdx: number)
  toString(): string
}

function isSortable(type: unknown): boolean
function isTruncated(v: unknown): v is TruncatedCell
```

**Cache:** `done` holds resolved `LoadedPage` values, keyed by page number. `pages` holds in-flight `Promise`s. `evict()` keeps the `maxPages` (default 64) pages closest to the most recently requested page.

**Prefetch:** Every call to `page(n)` automatically calls `prefetch(n+1)` and `prefetch(n-1)`. Prefetch failures are swallowed silently.

**Abort signal:** `page()` calls `ViewerClient.race()`, so the caller's signal only abandons waiting; shared/prefetch requests continue running.

---

### `state` — `src/lib/core/state.ts`

**Purpose:** Creates and manages a `StudioState` store with optional URL sync.

#### Main exports

```ts
function createStudioState(opts?: {
  onStateChange?: (s: StudioState) => void
  syncUrl?: boolean
  defaults?: Partial<StudioState>
}): StudioStateStore

function readUrl(search: string): Partial<StudioState>
function writeUrl(state: StudioState): string
function studioStateValue(store: StudioStateStore): StudioState

const INITIAL: StudioState
```

**URL parameters:** `?p=` (page), `?row=`, `?config=`, `?split=`, `?q=` (search), `?where=`, `?sort=` (`column:asc|desc`), `?sql=` (presence means sql mode).

**Controlled vs. uncontrolled:**
- Uncontrolled (default): state lives in the store, URL is updated via `replaceState`.
- Controlled: pass `state` prop to `DataStudio` and handle `onStateChange`. The store is kept in sync by `$effect(() => { if (controlledState) studio.set(controlledState) })`.

---

### `cells` — `src/lib/core/cells.ts`

**Purpose:** Maps `FeatureType` to a `CellKind` enum and provides text-rendering utilities.

#### Main exports

```ts
type CellKind =
  | 'text' | 'number' | 'bool' | 'label'
  | 'image' | 'audio' | 'video'
  | 'nested' | 'binary' | 'array'
  | 'translation' | 'json' | 'pdf' | 'mesh'

function cellKind(type: unknown): CellKind
function compactJson(v: unknown, max?: number): string   // default 200 chars
function cellToString(v: unknown): string                // null/undefined → ''
function isTruncated(v: unknown): v is TruncatedCell
```

---

### `stats` — `src/lib/core/stats.ts`

**Purpose:** Converts a `ColumnStatistics` API response into `Bar[]` suitable for the histogram component. Generates clickable `ColumnFilter` objects for supported column types.

#### Main exports

```ts
interface ColumnFilter { where: string; key: string }
interface Bar { label: string; count: number; filter?: ColumnFilter }

function toBars(
  stat: ColumnStatistics,
  feature: Feature | undefined
): { bars: Bar[]; nan: number } | undefined
```

**Supported types:**
| Column type | Bars from | Clickable |
|---|---|---|
| `float`, `int` | `histogram.hist` / `bin_edges` (numbers) | ✓ numeric range |
| `datetime` | `histogram.hist` / `bin_edges` (ISO-8601 strings) | — |
| `class_label` | `frequencies` record | ✓ index equality |
| `bool` | `frequencies` record | ✓ bool equality |
| `string_label` | `frequencies` record | ✓ string equality |
| `string_text` | — | — (nan only) |
| `audio`, `image`, `video` | — | — (nan only) |
| `list` | `histogram` (length distribution) | — |

Returns `undefined` when no data is renderable at all.

---

### `duckdb` — `src/lib/core/duckdb.ts`

**Purpose:** Creates a `SqlEngine` backed by `@duckdb/duckdb-wasm`. Registers Parquet shards via HTTP range reads (with buffer fallback for CORS) and exposes them as a single `data` view.

#### Main exports

```ts
async function createDuckDbEngine(
  parquetFiles: ParquetFile[],
  opts?: DuckDbEngineOptions
): Promise<SqlEngine>

interface DuckDbEngineOptions {
  bundle?: DuckDbBundle | 'jsdelivr'
  logger?: 'debug' | 'silent'
  registerParquet?: 'url' | 'buffer'
  tableName?: string    // default 'data'
  maxRows?: number      // default 10_000
}
```

A singleton `AsyncDuckDB` instance is reused across calls. The first call to `createDuckDbEngine()` boots WASM; subsequent calls for different shards reconnect to the same instance.

---

### `sql` — `src/lib/core/sql.ts`

**Purpose:** Lightweight alternative SQL engine using `squirreling` + `hyparquet`. Approximately 13 KB gzip. Streams row groups; reads only projected columns; uses HTTP Range requests.

#### Main exports

```ts
async function parquetSource(
  files: ParquetFile[],
  signal?: AbortSignal
): Promise<ScannableDataSource>

async function runSql(opts: {
  source: ScannableDataSource
  query: string
  maxRows?: number
  signal?: AbortSignal
}): Promise<SqlResult>

function squirrelingEngine(source: ScannableDataSource): SqlEngine
```

Loaded from the `hf-data-studio/sql` export condition; not included in the default bundle.

---

### `sqlEngine` — `src/lib/core/sqlEngine.ts`

**Purpose:** Defines the `SqlEngine` interface and factory types used to plug in custom SQL backends.

#### Main exports

```ts
type SqlPrimitive = string | number | bigint | boolean | null | Date | SqlPrimitive[] | { [k: string]: SqlPrimitive }

interface SqlResult {
  columns: string[]
  rows: Record<string, SqlPrimitive>[]
  truncated: boolean
  ms: number
}

interface SqlEngine {
  run(query: string, opts?: { signal?: AbortSignal; maxRows?: number }): Promise<SqlResult>
}

interface SqlEngineContext {
  client: ViewerClient
  target: Target
  parquetFiles: ParquetFile[]
}

type SqlEngineFactory = (ctx: SqlEngineContext) => SqlEngine | Promise<SqlEngine>
```

---

### `csv` — `src/lib/core/csv.ts`

**Purpose:** Serializes `SqlResult` rows to RFC 4180 CSV and triggers a browser download.

#### Main exports

```ts
function toCsv(columns: string[], rows: Record<string, SqlPrimitive>[]): string
function downloadCsv(filename: string, csv: string): void
```

`toCsv` handles `null`, `undefined`, `bigint`, `Date`, and nested objects (JSON-encoded). Fields containing `,`, `"`, `\n`, or `\r` are double-quoted.

---

### `parquetExport` — `src/lib/core/parquetExport.ts`

**Purpose:** Serializes `SqlResult` rows to Parquet using `hyparquet-writer` (lazy import) and triggers a browser download.

#### Main exports

```ts
async function toParquet(
  columns: string[],
  rows: Record<string, SqlPrimitive>[]
): Promise<ArrayBuffer>

async function downloadParquet(
  filename: string,
  columns: string[],
  rows: Record<string, SqlPrimitive>[]
): Promise<void>
```

`hyparquet-writer` is loaded lazily via `import()` to keep the initial bundle size small.

---

### `strings` — `src/lib/core/strings.ts`

**Purpose:** Defines the `DataStudioLabels` interface (all user-visible strings), the `DEFAULT_LABELS` English defaults, and the `format()` template helper.

#### Main exports

```ts
interface DataStudioLabels { /* 60+ string fields */ }

const DEFAULT_LABELS: DataStudioLabels

function format(template: string, vars: Record<string, string | number>): string
// example: format('{n} rows', { n: 1000 }) → '1000 rows'
```

---

### `types` — `src/lib/core/types.ts`

**Purpose:** TypeScript types for the HF `datasets` feature type system and all `datasets-server` API response shapes.

Key types:

- `FeatureType` — discriminated union of all HF datasets feature types
- `Feature` — `{ feature_idx, name, type: FeatureType }`
- `ViewerRow` — `{ row_idx, row, truncated_cells }`
- `RowsResponse`, `SplitsResponse`, `IsValidResponse`, `ParquetResponse`, `StatisticsResponse`, `InfoResponse`, `SizeResponse`, `CroissantResponse`
- `StudioState` — `{ config?, split?, page, row?, query, mode, sql? }`
- `DataStudioFeatures` — feature toggle flags
- `ColumnStatistics`, `ColumnType`, `FloatStatisticsItem`, `IntStatisticsItem`, etc.

All are re-exported from `index.ts` via `export type * from './core/types'`.

---

### `constants` — `src/lib/core/constants.ts`

**Purpose:** Package-wide constants.

```ts
const DEFAULT_SQL = 'SELECT * FROM data LIMIT 100'
```
