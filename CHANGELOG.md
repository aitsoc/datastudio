# Changelog

All notable changes to `hf-data-studio` are documented here. This project follows [Semantic Versioning](https://semver.org/).

## [1.1.0] — 2026-12-02

### Added
- All official dataset-viewer API endpoints: `/croissant-crumbs`, `/compatible-libraries`, `/hub-cache`, `/opt-in-out-urls`, config-level `/parquet`
- New components: `CroissantPanel`, `CompatibleLibraries`, `DatasetInfo`, `FeatureTypeBadge`
- Complete feature type coverage: `Video`, `Array2D-5D`, `Translation`, `TranslationVariableLanguages`, `Pdf`, `Mesh`, `LargeList`, `Json`
- Full statistics column type coverage: `datetime` (string bin edges, display only), `string_text`, `audio`/`image`/`video`, `list` length histogram
- Search result text highlighting in string cells
- Keyboard navigation: Escape closes row detail; ←→ pages; ↑↓ navigates rows in detail panel
- Tab/Shift+Tab focus trap in row detail panel
- Cross-page row detail: `?row=N` loads the row even if it's not on the current page
- `isSortable` correctly excludes `datetime` columns (timestamp, date32/64, duration)
- `where` filter ↔ histogram bar bidirectional sync
- SQL Console: copy link button, Tab indentation, `aria-sort` on `<th>`
- Page input validation with shake animation on invalid input
- `DataTable` passes `searchQuery` to `CellView` for highlighting
- `SvelteMap` for query source LRU cache
- `RowDetail` uses `role="dialog"` with proper keyboard focus trap
- Parquet pending/failed status shown in SQL tab

### Fixed
- `Histogram.svelte` crash when `bars.length === 0` (division by zero)
- `QuerySource.evict()` LRU correctness: uses `Array.from()` snapshot of Map keys
- `QuerySource.prefetch()` guards against `pageCount === 0` and out-of-range pages
- `DatasetInfo.svelte` uses `$effect` + SSR guard instead of `onMount`
- `/croissant-crumbs` endpoint name (was incorrectly `/croissant`)
- `SizeResponse` reflects correct three-level structure (dataset/configs/splits)
- `truncated_cells` correctly wraps values in `TruncatedCell` before passing to `CellView`
- Token redaction in error messages to prevent credential leakage
- 46 ESLint errors resolved (browser globals, SvelteMap, writable $derived, stale ignores)

### Changed
- SQL Console uses config-level parquet (no split param) for cross-split queries via `union_by_name`
- `/parquet` now accepts optional `split` param (omitting returns all shards for the config)

## [1.0.0]

### Added
- **Svelte 5 / SvelteKit** component `DataStudio` (`@sveltejs/package`, ESM, `svelte` peer), styled via `hf-data-studio/style.css`.
- Full HF Data Studio parity on the official **`huggingface/dataset-viewer`** backend:
  - 100-row paged virtualized table; `/first-rows` for page 0; subset/split; full-text search (`/search`, 300 ms debounce);
    `where` filtering (`/filter`); server-side sorting (scalar + ClassLabel); per-column `/statistics` histograms
    (click-to-filter; missing; top-N); **preview-only** mode (`is-valid.viewer=false,preview=true`); **partial >5GB** notice.
  - HF `datasets` `FeatureType` cell rendering: `Value`, `ClassLabel`, `Image`, `Audio`, `Sequence`/`List`, nested, `binary`, `null`; truncated cells.
  - Row inspection (`RowDetail`); shareable URL `?p=&row=&q=&where=&sort=&sql=&config=&split=` + `popstate`; controlled + uncontrolled state.
- **SQL Console** (`SqlConsole`): in-browser SQL on the HF **Parquet** export, table `data`, **DuckDB-WASM** (`@duckdb/duckdb-wasm`, latest)
  default + **squirreling + hyparquet** lightweight alternative + **pluggable `SqlEngine`/`SqlEngineFactory`**; lazy-loaded;
  streaming; 10,000-row cap; result sorting; **CSV + Parquet download**; ⌘/Ctrl+Enter; i18n.
- **Performance core**: `ViewerClient` (inflight dedupe, memoized metadata, `/first-rows`, `Retry-After` + exponential backoff + jitter,
  429/5xx/network retry, `AbortSignal.race`, injectable `fetch`, Bearer token); `QuerySource` (page cache + inflight dedupe + adjacent prefetch +
  LRU 64); component **LRU 6**; parallel statistics; bounded rendering; tree-shakeable.
- **i18n** `labels` + `DEFAULT_LABELS`; light/dark; ARIA; SSR-safe.
- Framework-agnostic `core/` (`ViewerClient`, `QuerySource`, `createStudioState`, `readUrl`/`writeUrl`, `toBars`, `cellKind`, `createDuckDbEngine`,
  `runSql`, `toCsv`/`toParquet`, types …); subpaths `hf-data-studio/sql`, `hf-data-studio/duckdb`, `hf-data-studio/style.css`.
- Full **English** source; strict TypeScript; `svelte-check` 0/0; Vitest render test; ESLint + Prettier; `publint`; CI.
