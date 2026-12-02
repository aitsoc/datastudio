# Contributing to HF Data Studio

## Overview

HF Data Studio is an npm package (`hf-data-studio`) that re-implements the official Hugging Face Data Studio as a reusable Svelte 5 component. It sits on top of the official [`huggingface/dataset-viewer`](https://github.com/huggingface/dataset-viewer) backend (`datasets-server` API) and ships a virtualized data table, full-text search, SQL/filter, column statistics, and an in-browser SQL console powered by DuckDB-WASM.

The package is fully backend-agnostic: it only speaks the public `datasets-server` REST API. Any conformant backend (including a same-origin SvelteKit proxy) works without changes to the component.

## Tech stack

| Concern | Library |
|---|---|
| UI framework | Svelte 5 (runes API) |
| App shell / dev server | SvelteKit 2 |
| Language | TypeScript strict |
| In-browser SQL (default) | `@duckdb/duckdb-wasm` (lazy) |
| In-browser SQL (alternative) | `squirreling` + `hyparquet` |
| Parquet read (squirreling path) | `hyparquet` + `hyparquet-compressors` |
| Parquet write (SQL download) | `hyparquet-writer` |
| Tests | vitest + jsdom |

All runtime dependencies are pinned in `package.json`. `svelte` is a peer dependency.

## Repository layout

```
src/
  lib/
    core/           # framework-agnostic TypeScript; no Svelte import
      types.ts        # HF datasets feature types + datasets-server API types
      client.ts       # ViewerClient — HTTP client, caching, retry
      source.ts       # QuerySource — pagination, prefetch, LRU page cache
      state.ts        # createStudioState — URL sync, controlled/uncontrolled
      cells.ts        # cellKind(), cellToString(), compactJson()
      stats.ts        # toBars() — ColumnStatistics → Bar[]
      duckdb.ts       # createDuckDbEngine() — DuckDB-WASM SqlEngine
      sql.ts          # squirreling/hyparquet alternative engine
      sqlEngine.ts    # SqlEngine interface + factory types
      csv.ts          # toCsv(), downloadCsv()
      parquetExport.ts# toParquet(), downloadParquet()
      strings.ts      # DataStudioLabels interface + DEFAULT_LABELS + format()
      constants.ts    # DEFAULT_SQL
    components/     # Svelte 5 components
      DataStudio.svelte       # root component; all public props live here
      DataTable.svelte        # virtualized table with sticky header
      CellView.svelte         # single-cell renderer for every HF feature type
      Histogram.svelte        # SVG bar chart in column header
      RowDetail.svelte        # slide-in row inspection panel
      SqlConsole.svelte       # SQL editor + result table
      FeatureTypeBadge.svelte # colored type pill in column header
      DatasetInfo.svelte      # collapsible /size + /info bar
    index.ts        # public API surface
    styles.css      # all ds-* classes; CSS variables
  routes/
    +page.svelte    # local dev demo page

test/
  render.test.ts   # vitest + jsdom component tests

mock/              # (if present) static JSON fixtures for offline dev
```

## Development setup

```bash
# 1. install
npm install

# 2. start the SvelteKit dev server (uses +page.svelte as the demo)
npm run dev

# 3. type-check (zero errors required before merging)
npm run check

# 4. run tests
npm test

# 5. build the package (output → dist/)
npm run build
```

The dev server points at `https://datasets-server.huggingface.co` by default. To avoid CORS during development, proxy it via SvelteKit — see the README for the one-file `src/routes/viewer-api/[...path]/+server.ts` snippet.

## Code conventions

### Svelte 5 runes only

All component state uses the Svelte 5 runes API:

- `$state()` for mutable reactive state
- `$derived()` / `$derived.by()` for computed values
- `$effect()` for side effects (data fetching, DOM updates)
- `$props()` for component props

**Never** use Svelte 4 stores (`writable`, `readable`, `derived` from `svelte/store`) inside components. The one exception is `state.ts`, which uses Svelte stores internally but only to implement `createStudioState()` — that module is framework-agnostic glue, not a component.

### i18n: all user-facing strings go through `DataStudioLabels`

Every string the user sees must come from the `labels` prop (type `DataStudioLabels`, defined in `strings.ts`). This includes button text, error messages, aria-labels, placeholders, tooltips, and badge labels.

Steps:
1. Add a new key to the `DataStudioLabels` interface in `strings.ts`.
2. Add the default English value to `DEFAULT_LABELS` in the same file.
3. Use `labels.yourKey` (or `format(labels.yourKey, { var: value })` for templates) in the component.
4. Never hardcode a user-visible string in a `.svelte` file.

The `format()` helper performs `{key}` substitution — `format(labels.rowsCount, { n: 1000 })` → `"1,000 rows"`.

### CSS: `ds-*` classes and CSS variables only

All CSS classes use the `ds-` prefix (BEM-inspired):

```
ds-root           component root
ds-toolbar        top bar
ds-tabs           tab strip
ds-table-wrap     table scroll container
ds-table-el       <table> element
ds-row            table row
ds-cell           table cell
ds-hist           histogram container
ds-bar            histogram bar SVG rect
ds-detail         row detail panel
ds-sql            SQL console container
…
```

Theming is entirely CSS variable-driven from `ds-root`:

```css
--ds-bg       background
--ds-fg       foreground text
--ds-panel    panel/header background
--ds-border   border color
--ds-accent   accent/link color
--ds-muted    secondary text
--ds-err      error color
```

**Do not** use Tailwind, inline styles for layout (the `style` attribute is only used for computed values like `height`), or any class outside the `ds-` namespace.

### SSR safety

Components must not access `window`, `document`, or `location` outside:
- `$effect()` blocks (which only run in the browser)
- `onMount()` callbacks
- Explicit `typeof window !== 'undefined'` guards

`DatasetInfo.svelte` uses `onMount()` for its fetch precisely because it must not run on the server.

`state.ts` guards all `location`/`history` and `window.addEventListener` calls with `typeof location !== 'undefined'` / `typeof window !== 'undefined'`.

### Core modules: framework-agnostic TypeScript

All files under `src/lib/core/` must be plain TypeScript with zero Svelte imports. They are designed to work outside a Svelte context (e.g., in a plain Node.js script or a React app). Tests for these modules run in vitest without any Svelte runtime.

The only exception is `state.ts`, which imports `svelte/store` for the `writable`/`get` primitives — but its exports (`createStudioState`, `readUrl`, `writeUrl`) are still usable from vanilla TS as long as a Svelte store-compatible `get()` is available.

### Tests

Tests live in `test/render.test.ts` and use **vitest + jsdom**. All network calls are mocked via `vi.fn()` — no real HTTP requests.

Rules:
- Mock `fetch` before mounting any component.
- Use `flushSync()` after `mount()` to settle initial reactive state.
- Assert against the DOM using standard `document.querySelector` / `textContent` / `getAttribute`.
- Never call real endpoints; mock every URL path the component might hit (`is-valid`, `splits`, `first-rows`, `rows`, `statistics`, `parquet`).

---

## Adding a new HF feature type

HF `datasets` adds new `FeatureType` variants occasionally. To support one:

1. **`src/lib/core/types.ts`** — add the new union member to `FeatureType`:
   ```ts
   | { _type: 'NewType'; someField: string }
   ```

2. **`src/lib/core/cells.ts`** — add a `case` to `cellKind()` returning the appropriate `CellKind`. If no existing kind fits, define a new `CellKind` string literal and add it to the `CellKind` union.

3. **`src/lib/components/CellView.svelte`** — add an `{:else if kind === 'newKind'}` branch to the render tree. Keep the branch beside related types for readability.

4. **`src/lib/components/FeatureTypeBadge.svelte`** — add a `case 'NewType':` to `badgeText()` returning the display label. Add a matching `case` to `colorClass()` returning an existing or new color class. If new, add the CSS rule to the `<style>` block.

5. **`test/render.test.ts`** — add a test that mounts `DataStudio` (or just `CellView`) with a mock response containing the new feature type, and asserts the correct output is rendered.

---

## Adding a new statistics column type

The `/statistics` endpoint may return new `column_type` values. To render them:

1. **`src/lib/core/types.ts`** — add the new string to `ColumnType` union.

2. **`src/lib/core/stats.ts`** — add a branch in `toBars()`. Return `{ bars: [], nan }` for display-only types, or construct `Bar[]` with optional `ColumnFilter` objects for clickable histograms.

3. **`src/lib/components/Histogram.svelte`** — if the new type needs a distinct visual treatment (e.g. a color change), add a conditional class or style. The base SVG rendering is shared.

4. **`test/render.test.ts`** — add a test that passes mock statistics containing the new column type and verifies the histogram renders.

---

## Adding a new API endpoint

The `datasets-server` API occasionally ships new endpoints. To wire one in:

1. **`src/lib/core/types.ts`** — define the response shape:
   ```ts
   export interface NewEndpointResponse { … }
   ```

2. **`src/lib/core/client.ts`** — add a method to `ViewerClient`:
   ```ts
   newEndpoint(dataset: string, …) {
     return this.get<NewEndpointResponse>('/new-endpoint', { dataset, … }, { memo: true })
   }
   ```
   Pass `{ memo: true }` for metadata endpoints that don't change per-request (e.g. schema info). Omit it for data endpoints.

3. **`src/lib/index.ts`** — the type is re-exported automatically via `export type * from './core/types'`. If the method itself needs to be directly accessible, it's part of `ViewerClient` which is already exported.

4. Write a test that mocks the new endpoint URL path.

---

## Build and publish

```bash
# type-check (must pass with zero errors/warnings)
npm run check

# lint
npm run lint

# build the package into dist/
npm run build
# → svelte-package compiles src/lib → dist/

# verify package.json exports and type resolution
npm run lint:package
# runs publint + @arethetypeswrong/cli

# publish
npm publish
```

The build output is ESM only. `svelte-package` processes `.svelte` files and emits `.js` + `.d.ts`. The CSS is emitted as `dist/styles.css` and exposed as the `./style.css` export condition.

## Versioning and changelog

This project follows [Semantic Versioning](https://semver.org/):

- **patch** (`1.0.x`): bug fixes, documentation updates, internal refactors with no API change.
- **minor** (`1.x.0`): new props, new exported symbols, new feature support — all backward-compatible.
- **major** (`x.0.0`): breaking changes to any prop signature, exported type, or CSS variable contract.

Changes are recorded in `CHANGELOG.md` using the [Keep a Changelog](https://keepachangelog.com/) format. Each entry goes under `## [Unreleased]` during development and is moved to a versioned section at release time.

Sections per release: `Added`, `Changed`, `Deprecated`, `Removed`, `Fixed`, `Security`.
