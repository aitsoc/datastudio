// ── main entry (Svelte 5) ───────────────────────────────────────────────────

// components
export { default as DataStudio } from './components/DataStudio.svelte'
export type { SqlEngineProp } from './components/SqlConsole.svelte'
export { default as SqlConsole } from './components/SqlConsole.svelte'
export { default as CellView } from './components/CellView.svelte'
export { default as Histogram } from './components/Histogram.svelte'
export { default as DataTable } from './components/DataTable.svelte'
export { default as RowDetail } from './components/RowDetail.svelte'
export { default as FeatureTypeBadge } from './components/FeatureTypeBadge.svelte'
export { default as DatasetInfo } from './components/DatasetInfo.svelte'
export { default as CroissantPanel } from './components/CroissantPanel.svelte'
export { default as CompatibleLibraries } from './components/CompatibleLibraries.svelte'

// framework-agnostic core (usable outside Svelte too)
export { ViewerClient, ViewerError, PAGE_SIZE, orderByClause, quoteIdent, quoteString, type ClientOptions } from './core/client'
export { QuerySource, TruncatedCell, isSortable, isTruncated, type Target, type LoadedPage } from './core/source'
export { cellKind, compactJson, cellToString, type CellKind } from './core/cells'
export { toBars, type ColumnFilter, type Bar } from './core/stats'

// SQL
export { DEFAULT_SQL } from './core/constants'
export type { SqlEngine, SqlEngineContext, SqlEngineFactory, SqlPrimitive, SqlResult } from './core/sqlEngine'
export { createDuckDbEngine, type DuckDbEngineOptions, type DuckDbBundle } from './core/duckdb'
export { toCsv, downloadCsv } from './core/csv'
export { toParquet, downloadParquet } from './core/parquetExport'

// state
export { createStudioState, INITIAL as INITIAL_STATE, readUrl, writeUrl, studioStateValue, type StudioStateStore } from './core/state'

// strings
export { DEFAULT_LABELS, format as formatLabel, type DataStudioLabels } from './core/strings'

// types (HF datasets feature types + dataset-viewer API)
export type * from './core/types'

// stylesheet: import 'hf-data-studio/style.css' in your app
