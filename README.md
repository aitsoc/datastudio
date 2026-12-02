# hf-data-studio

**Hugging Face Data Studio as a reusable [Svelte 5](https://svelte.dev) component, for SvelteKit.**

[![npm](https://img.shields.io/npm/v/hf-data-studio)](https://www.npmjs.com/package/hf-data-studio)
[![license](https://img.shields.io/npm/l/hf-data-studio)](./LICENSE)

A complete, top-performance re-implementation of the official Hugging Face **Data Studio** experience as an npm package.
Backend-agnostic UI on top of the official open-source backend [`huggingface/dataset-viewer`](https://github.com/huggingface/dataset-viewer)
(the `datasets-server` API at `https://datasets-server.huggingface.co`). Cell/feature rendering matches HF
[`datasets`](https://github.com/huggingface/datasets) `FeatureType`s exactly. In-browser SQL is powered by
[`@duckdb/duckdb-wasm`](https://github.com/duckdb/duckdb-wasm) reading the HF **Parquet** export.

> Built on `dataset-viewer` + `duckdb-wasm` + HF `datasets` feature types. All 14 backend API endpoints supported.

## Install

```bash
npm i hf-data-studio
# peer dependency: svelte ^5
```

## Usage (SvelteKit)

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
/>
```

`<DataStudio>` renders a **Data** tab (virtualized table, 100 rows/page) and a **SQL Console** tab, with subset/split
selectors, full-text search, `where` filtering, server-side sorting, per-column statistics histograms, row inspection
panel, and shareable URLs — all matching the official HF Data Studio experience.

### Props

| prop | type | default | description |
|---|---|---|---|
| `endpoint` | `string` | **required** | dataset-viewer base URL (`https://datasets-server.huggingface.co` or same-origin proxy) |
| `dataset` | `string` | **required** | `"namespace/name"` |
| `token` | `string` | – | HF access token for private/gated datasets (`Authorization: Bearer`) |
| `config` | `string` | first config | subset name |
| `split` | `string` | `train` → first | split name |
| `height` | `number \| string` | `640` | CSS height (px or any CSS value) |
| `className` | `string` | `''` | extra CSS class on the root element |
| `features` | `DataStudioFeatures` | see below | feature toggles |
| `syncUrl` | `boolean` | `false` | bidirectional URL sync (`?p=&row=&q=&where=&sort=&sql=&config=&split=`) + `popstate` |
| `state` | `StudioState` | – | controlled state (use with `onStateChange`) |
| `onStateChange` | `(s: StudioState) => void` | – | state change callback (controlled mode) |
| `labels` | `Partial<DataStudioLabels>` | English | i18n — override any user-facing string |
| `sqlEngine` | `SqlEngine \| SqlEngineFactory` | DuckDB-WASM | pluggable SQL engine |
| `onError` | `(e: unknown) => void` | – | error callback |

#### `features` toggles

| toggle | default | description |
|---|---|---|
| `stats` | `true` | column statistics histograms |
| `search` | `true` | full-text search input |
| `filter` | `true` | `where` filter input |
| `sql` | `true` | SQL Console tab |
| `partialNote` | `true` | banner for >5 GB / non-native-Parquet datasets |
| `previewNote` | `true` | banner for preview-only datasets |
| `showInfo` | `true` | dataset info bar (rows, columns, Parquet size) |
| `showLibraries` | `false` | compatible-libraries code snippets |

### Same-origin proxy (recommended)

Avoid CORS issues by proxying the backend through your app. SvelteKit example:

```ts
// src/routes/viewer-api/[...path]/+server.ts
export const GET = ({ params, url, request }) =>
  fetch(`https://datasets-server.huggingface.co/${params.path}${url.search}`, {
    headers: { authorization: request.headers.get('authorization') ?? '' },
  })
```

Then set `endpoint="/viewer-api"` on `<DataStudio>`.

## Additional components

All components can be used individually outside `<DataStudio>`:

| component | description |
|---|---|
| `CroissantPanel` | Croissant ML JSON-LD metadata card (calls `/croissant-crumbs`) |
| `CompatibleLibraries` | Loading code snippets for datasets/pandas/polars/etc. (calls `/compatible-libraries`) |
| `DatasetInfo` | Dataset size card: rows, columns, Parquet bytes per split/config/dataset (calls `/size`) |
| `FeatureTypeBadge` | Inline pill badge showing a column's HF feature type |

```svelte
<script lang="ts">
  import {
    CroissantPanel,
    CompatibleLibraries,
    DatasetInfo,
    FeatureTypeBadge,
  } from 'hf-data-studio'
  import 'hf-data-studio/style.css'
  import { ViewerClient } from 'hf-data-studio'

  const client = new ViewerClient({ endpoint: 'https://datasets-server.huggingface.co' })
</script>

<DatasetInfo dataset="namespace/name" config="default" split="train" {client} />
<CompatibleLibraries dataset="namespace/name" {client} />
<CroissantPanel dataset="namespace/name" {client} />
```

## Features (parity with official HF Data Studio)

- **Virtualized, paged table** — 100 rows/page; `/first-rows` for page 0 (CDN cache); sticky header + sticky row-number column.
- **Full-text search** — `/search`; case-insensitive including nested strings; 300 ms debounce.
- **Filtering** — `/filter` `where` clause (SQL-ish predicates: `=`, `<>`, `!=`, `<`, `>`, `<=`, `>=`, `AND`, `OR`, `NOT`, `LIKE`, `ILIKE`, `GLOB`, `SIMILAR TO`, `~`, quoted identifiers, `null`, `true/false`, sub-columns).
- **Server-side sorting** — `orderby`; scalar + `ClassLabel` columns only; datetime columns excluded.
- **Column statistics** — `/statistics`; distribution histograms in column headers; click a bar to set a `where` filter (`float`/`int` range, `class_label`, `bool`, `string_label`); missing-value nan bar; `datetime`/`list`/`string_text`/media — display only.
- **Rich cells** — full HF `datasets` feature type coverage:
  - `Value` (all dtypes: `bool`, integers, floats, `binary`, dates, strings)
  - `ClassLabel` (shows name, not index)
  - `Image` (lazy-loaded thumbnail with width×height tooltip)
  - `Audio` (`<audio controls>`)
  - `Video` (`<video controls>`)
  - `Sequence` / `List` / `LargeList`
  - `Array2D` – `Array5D` (shape badge + compact JSON preview)
  - `Translation` / `TranslationVariableLanguages`
  - `Pdf` (page-count badge)
  - `Mesh` (3D badge)
  - Nested structs / `Json`
  - `null` values and **truncated-cell** badge
  - **Search result highlighting** in string cells
- **Feature type badges** — column type pill in every header (`string`, `int64`, `ClassLabel`, `Image`, `Sequence[float32]`, …).
- **Row inspection** — double-click → slide-in detail panel; `?row=N` URL sync loads the correct page automatically; cross-page fetch (single-row `/rows?offset=N&length=1`); keyboard navigation (Escape closes; ↑↓ moves between rows); Tab/Shift+Tab focus trap.
- **Subsets / splits** — selectors shown when multiple configs or splits are available.
- **SQL Console** — full DuckDB SQL on the HF Parquet export; table name `data`; `union_by_name` across all splits; streaming; ⌘/Ctrl+Enter shortcut; Tab indentation; sort result columns; CSV + Parquet download; copy shareable link (`?sql=`); **10,000-row** result cap; lazy-loaded (SQL engine not initialized until first use).
- **Preview mode** — `viewer=false, preview=true` → first 100 rows, no sort/filter/search/stats.
- **Partial datasets** — `>5 GB` / non-native-Parquet notice.
- **Dataset info bar** — row count, column count, Parquet size per split/config/dataset (expandable).
- **Compatible libraries panel** — datasets/pandas/polars/Croissant code snippets (opt-in).
- **Croissant metadata** — JSON-LD schema.org card with license, keywords, file distribution.
- **Parquet processing status** — pending/failed conversion notices in the SQL tab.
- **i18n** — all user-facing strings overridable via `labels` prop.
- **Light/dark mode** — `prefers-color-scheme` CSS variables.
- **SSR-safe** — no browser APIs at module level; `typeof window` guards throughout.
- **Accessible** — ARIA tabs, `aria-sort`, `role="dialog"` row detail, keyboard navigation, `role="alert"` errors.

## SQL engine

The default engine is `@duckdb/duckdb-wasm` — full DuckDB SQL, lazy-loaded, WASM bundle from jsDelivr CDN (or self-hosted via the `bundle` option). Parquet shards are registered by URL (HTTP Range requests) with a full-download fallback. Each engine instance gets its own DuckDB connection (isolated `CREATE VIEW`), so multiple `<DataStudio>` components on the same page don't interfere.

**Pluggable:** implement `SqlEngine` or pass a `SqlEngineFactory`:

```ts
import { createDuckDbEngine } from 'hf-data-studio/duckdb'    // default — full DuckDB
import { squirrelingEngine, parquetSource } from 'hf-data-studio/sql'  // lightweight ~13 KB alternative
```

```ts
// Custom engine example
const engine: SqlEngine = {
  async run(query, { signal, maxRows } = {}) {
    // ... your implementation
    return { columns: [...], rows: [...], truncated: false, ms: 0 }
  },
}
```

## Performance

- **Bounded rendering** — 100-row pages; `PAGE_SIZE = 100`; no unbounded lists anywhere.
- **Page cache** — per-query LRU 64 pages; inflight dedupe (concurrent requests for the same URL share one fetch); adjacent-page prefetch after every load.
- **Source LRU 6** — 6 `(dataset, config, split, query)` sources cached; instant revisit without re-fetching.
- **Source abort** — superseded `QuerySource` instances abort in-flight background requests.
- **Metadata memoization** — `/splits`, `/is-valid`, `/parquet`, `/statistics`, `/info`, `/size`, `/croissant-crumbs`, `/compatible-libraries`, `/hub-cache` are memoized (capped at 50 entries).
- **Parallel statistics** — stats fetched in parallel with the first page; never block first paint.
- **SQL lazy-load** — DuckDB-WASM not initialized until the user opens the SQL Console tab.
- **Retry** — exponential backoff + jitter; `Retry-After` header honored; 429/5xx/network errors retried; 4xx errors not retried.
- **Abort signal** — caller `signal` abandons waiting without cancelling the shared request (preserving prefetch behavior).
- **SQL** — DuckDB columnar engine; HTTP Range reads (projected-column); `union_by_name` across all config shards; `CREATE VIEW` per connection (isolated); early-stop at 10 k rows; `AbortSignal`-cancellable.
- **CSS** — `sideEffects` declared; tree-shakeable; `prefers-color-scheme` dark mode via CSS variables.

## Security

- **XSS** — `{@html}` used only for search highlighting; all backend/user content is HTML-escaped via `escHtml()` (escapes `&`, `<`, `>`, `"`, `'`) before inserting `<mark>` tags.
- **Token safety** — `Authorization: Bearer` tokens appear only in request headers; redacted from all error messages as `[REDACTED]`.
- **CSP** — DuckDB-WASM requires `script-src 'wasm-unsafe-eval'`. Recommended header: `Content-Security-Policy: script-src 'self' 'wasm-unsafe-eval'`.
- **CORS** — component is backend-agnostic; use a same-origin proxy to avoid CORS configuration.

## Backend contract (huggingface/dataset-viewer)

All 14 official endpoints are supported:

| endpoint | used for |
|---|---|
| `GET /is-valid` | capability detection (viewer/preview/search/filter/statistics) |
| `GET /splits` | config and split enumeration |
| `GET /first-rows` | page 0 (CDN-cached) |
| `GET /rows` | pages 1+; single-row cross-page detail |
| `GET /search` | full-text search |
| `GET /filter` | `where` + `orderby` |
| `GET /parquet` | Parquet shard URLs (config-level, all splits via `union_by_name`) |
| `GET /statistics` | per-column distributions |
| `GET /info` | dataset metadata |
| `GET /size` | row/column/byte counts at dataset/config/split level |
| `GET /croissant-crumbs` | Croissant ML JSON-LD metadata |
| `GET /compatible-libraries` | loading code snippets |
| `GET /hub-cache` | Hub-side index status |
| `GET /opt-in-out-urls` | LAION-style opt-in/opt-out URL scan counts |

All endpoints accept optional `Authorization: Bearer <token>` for private/gated datasets.

## Framework-agnostic core

The following are plain TypeScript with no Svelte dependency — usable in any framework or in Node.js:

```ts
import {
  ViewerClient,       // typed HTTP client for all 14 endpoints
  QuerySource,        // paged data source with LRU cache + prefetch
  createStudioState,  // Svelte store + URL sync
  readUrl, writeUrl,  // URL ↔ StudioState serialization
  toBars,             // ColumnStatistics → bar chart data
  cellKind,           // FeatureType → render kind
  createDuckDbEngine, // DuckDB-WASM SqlEngine factory
  toCsv, downloadCsv, // CSV serialization
  toParquet, downloadParquet, // Parquet serialization (hyparquet-writer)
  DEFAULT_LABELS,     // English i18n strings
} from 'hf-data-studio'
```

## Build / test / develop

```bash
npm i
npm run dev          # local demo at localhost:5173 (mock server included)
npm run check        # svelte-check — strict TypeScript, 0 errors
npm run lint         # ESLint
npm run build        # svelte-package → dist/
npm test             # vitest (71 tests)
```

The `mock/` directory contains a local HTTP server (`node mock/server.mjs`) that emulates all dataset-viewer endpoints using bundled sample data, so development works fully offline.

## License

MIT — see [LICENSE](./LICENSE).
