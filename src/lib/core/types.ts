/** Response types of the official `huggingface/dataset-viewer` REST API (datasets-server). */

/**
 * HF `datasets` feature descriptor. Nested features recurse; unknown shapes fall through to the catch-all member.
 * See https://huggingface.co/docs/datasets/about_dataset_features
 */
export type FeatureType =
  | { _type: 'Value'; dtype: string }
  | { _type: 'ClassLabel'; names: string[] }
  | { _type: 'Image' }
  | { _type: 'Audio'; sampling_rate?: number }
  | { _type: 'Video' }
  | { _type: 'Sequence'; feature?: FeatureType; length?: number }
  | { _type: 'List'; feature?: FeatureType; length?: number }
  | { _type: 'LargeList'; feature?: FeatureType }
  | { _type: 'Translation'; languages: string[] }
  | { _type: 'TranslationVariableLanguages'; languages?: string[] }
  | { _type: 'Array2D'; shape: number[]; dtype: string }
  | { _type: 'Array3D'; shape: number[]; dtype: string }
  | { _type: 'Array4D'; shape: number[]; dtype: string }
  | { _type: 'Array5D'; shape: number[]; dtype: string }
  | { _type: 'Pdf' }
  | { _type: 'Mesh' }
  | { _type?: string; [k: string]: unknown }
  | FeatureType[]
  | { [k: string]: FeatureType }

export interface Feature {
  feature_idx: number
  name: string
  type: FeatureType
}

export interface ViewerRow {
  /** original row index in the split (dataset order, unaffected by search/filter/sort) */
  row_idx: number
  row: Record<string, unknown>
  /** columns whose value was truncated by the backend */
  truncated_cells: string[]
}

export interface RowsResponse {
  features: Feature[]
  rows: ViewerRow[]
  /** total rows after search/filter; full split size otherwise */
  num_rows_total: number
  num_rows_per_page: number
  /** true if only the first 5GB are served */
  partial?: boolean
}

export interface SplitInfo {
  dataset: string
  config: string
  split: string
}

export interface SplitsResponse {
  splits: SplitInfo[]
  pending?: SplitInfo[]
  failed?: SplitInfo[]
}

/** `/is-valid`. `viewer` = full dataset viewer; `preview` = first-100-rows fallback. */
export interface IsValidResponse {
  preview: boolean
  viewer: boolean
  search: boolean
  filter: boolean
  statistics: boolean
}

export interface ParquetFile {
  dataset: string
  config: string
  split: string
  url: string
  filename: string
  size: number
}

export interface ParquetPendingEntry {
  dataset: string
  config: string
  split: string
}

export interface ParquetFailedEntry {
  dataset: string
  config: string
  split: string
  error?: string
}

export interface ParquetResponse {
  parquet_files: ParquetFile[]
  /** splits whose Parquet conversion is still running */
  pending: ParquetPendingEntry[]
  /** splits whose Parquet conversion errored */
  failed: ParquetFailedEntry[]
  partial?: boolean
}

/** `/info` (subset selection, metadata) */
export interface DatasetSplitInfo {
  num_rows: number
  num_bytes: number
}

export interface DatasetConfigInfo {
  description?: string
  citation?: string
  homepage?: string
  license?: string
  features?: Record<string, unknown>
  splits?: Record<string, DatasetSplitInfo>
  [k: string]: unknown
}

export interface InfoResponse {
  dataset_info: Record<string, DatasetConfigInfo>
  partial?: boolean
}

/**
 * `/size` — per-dataset, per-config, and per-split byte/row counts.
 *
 * Official response (from dataset-viewer source):
 * {
 *   "size": {
 *     "dataset":  { dataset, num_bytes_original_files, num_bytes_parquet_files, num_bytes_memory, num_rows },
 *     "configs":  [{ dataset, config, num_bytes_*, num_rows, num_columns }],
 *     "splits":   [{ dataset, config, split, num_bytes_*, num_rows, num_columns }]
 *   }
 * }
 */
export interface DatasetSizeEntry {
  dataset: string
  /** total rows across all configs and splits */
  num_rows: number
  num_bytes_original_files?: number
  num_bytes_parquet_files: number
  num_bytes_memory: number
}

export interface ConfigSizeEntry {
  dataset: string
  config: string
  num_rows: number
  num_columns: number
  num_bytes_original_files?: number
  num_bytes_parquet_files: number
  num_bytes_memory: number
}

export interface SplitSizeEntry {
  dataset: string
  config: string
  split: string
  num_rows: number
  num_columns: number
  num_bytes_original_files?: number
  num_bytes_parquet_files: number
  num_bytes_memory: number
}

export interface SizeResponse {
  size: {
    dataset: DatasetSizeEntry
    configs: ConfigSizeEntry[]
    splits: SplitSizeEntry[]
  }
  pending?: unknown[]
  failed?: unknown[]
  partial?: boolean
}

/**
 * `/croissant-crumbs` — JSON-LD schema.org Dataset metadata (Croissant ML spec).
 * The official endpoint is `/croissant-crumbs`, not `/croissant`.
 */
export interface CroissantCrumbsResponse {
  '@context': Record<string, unknown>
  '@type': string
  name: string
  description?: string
  url?: string
  license?: string | string[]
  keywords?: string | string[]
  creator?: unknown
  publisher?: unknown
  datePublished?: string
  dateModified?: string
  distribution?: CroissantDistribution[]
  recordSet?: unknown[]
  [k: string]: unknown
}

export interface CroissantDistribution {
  '@type': string
  name?: string
  contentUrl?: string
  encodingFormat?: string
  sha256?: string
  [k: string]: unknown
}

/** @deprecated Use CroissantCrumbsResponse — the endpoint is `/croissant-crumbs` */
export type CroissantResponse = CroissantCrumbsResponse

/** `/compatible-libraries` — code snippets for loading the dataset with common libraries */
export interface CompatibleLibrary {
  library: string
  function: string
  loading_codes: CompatibleLibraryCode[]
}

export interface CompatibleLibraryCode {
  config_name: string
  arguments: Record<string, unknown>
  code: string
}

export interface CompatibleLibrariesResponse {
  libraries: CompatibleLibrary[]
  parquet_formats_enabled?: boolean
}

/** `/hub-cache` — Hub-side metadata about the dataset (like number of downloads, tags, etc.) */
export interface HubCacheResponse {
  preview: boolean
  viewer: boolean
  tags: string[]
  /**
   * Whether the dataset was cached. If false, some features may be unavailable.
   * This field is what the HF frontend uses to know if the dataset is indexed.
   */
  cache_exists: boolean
  [k: string]: unknown
}

/** `/opt-in-out-urls` — LAION-style opt-in/opt-out URL scan counts */
export interface OptInOutUrlsResponse {
  urls_columns: string[]
  num_opt_in_urls: number
  num_opt_out_urls: number
  num_urls: number
  num_scanned_rows: number
  has_urls_columns: boolean
  full_scan?: boolean
}

/**
 * Column types as returned by the `/statistics` endpoint.
 * Matches `ColumnType` enum in `statistics_utils.py` in `huggingface/dataset-viewer`.
 */
export type ColumnType =
  | 'float'
  | 'int'
  | 'bool'
  | 'list'
  | 'class_label'
  | 'string_label'
  | 'string_text'
  | 'audio'
  | 'image'
  | 'video'
  | 'datetime'

/** Histogram with numeric edges (float / int columns) */
export interface NumericHistogram {
  hist: number[]
  bin_edges: number[]
}

/** Histogram with ISO-8601 string edges (datetime columns) */
export interface DatetimeHistogram {
  hist: number[]
  bin_edges: string[]
}

/** `/statistics` column_statistics shape for `column_type === 'float'` */
export interface FloatStatisticsItem {
  nan_count: number
  nan_proportion: number
  min: number | null
  max: number | null
  mean: number | null
  median: number | null
  std: number | null
  histogram: NumericHistogram | null
}

/** `/statistics` column_statistics shape for `column_type === 'int'` */
export type IntStatisticsItem = FloatStatisticsItem

/** `/statistics` column_statistics shape for `column_type === 'datetime'` */
export interface DatetimeStatisticsItem {
  nan_count: number
  nan_proportion: number
  min: string | null
  max: string | null
  mean: string | null
  median: string | null
  /** ISO-8601 duration string */
  std: string | null
  histogram: DatetimeHistogram | null
}

/** `/statistics` column_statistics for `column_type === 'bool'` */
export interface BoolStatisticsItem {
  nan_count: number
  nan_proportion: number
  frequencies: Record<string, number>
}

/** `/statistics` column_statistics for `column_type === 'class_label'` */
export interface ClassLabelStatisticsItem {
  nan_count: number
  nan_proportion: number
  no_label_count: number
  no_label_proportion: number
  n_unique: number
  frequencies: Record<string, number>
}

/** `/statistics` column_statistics for `column_type === 'string_label'` */
export type StringLabelStatisticsItem = ClassLabelStatisticsItem

/**
 * `/statistics` column_statistics for `column_type === 'string_text'`.
 * No histogram — only character-count stats and nan proportion.
 */
export interface StringTextStatisticsItem {
  nan_count: number
  nan_proportion: number
  no_label_count: number
  no_label_proportion: number
  min?: number
  max?: number
  mean?: number
  median?: number
  std?: number
  histogram?: NumericHistogram
}

/** `/statistics` column_statistics for media types (`audio` | `image` | `video`). */
export interface MediaStatisticsItem {
  nan_count: number
  nan_proportion: number
}

/** `/statistics` column_statistics for `column_type === 'list'`. */
export interface ListStatisticsItem {
  nan_count: number
  nan_proportion: number
  min?: number
  max?: number
  mean?: number
  median?: number
  std?: number
  histogram?: NumericHistogram
}

export type SupportedStatistics =
  | FloatStatisticsItem
  | IntStatisticsItem
  | BoolStatisticsItem
  | ClassLabelStatisticsItem
  | StringLabelStatisticsItem
  | StringTextStatisticsItem
  | MediaStatisticsItem
  | ListStatisticsItem
  | DatetimeStatisticsItem

/** `/statistics`. `column_statistics` shape varies by `column_type`; read defensively. */
export interface ColumnStatistics {
  column_name: string
  column_type: ColumnType | string
  column_statistics: Record<string, unknown>
}

export interface StatisticsResponse {
  num_examples: number
  statistics: ColumnStatistics[]
  partial?: boolean
}

export type SortDirection = 'ascending' | 'descending'

export interface Sort {
  column: string
  direction: SortDirection
}

export interface Query {
  /** full-text search keyword (`/search`) */
  search: string
  /** `/filter` `where` clause */
  where: string
  /** single-column server-side sort */
  sort?: Sort
}

export interface StudioState {
  config?: string
  split?: string
  /** 0-based page number */
  page: number
  /** selected original row number, for the detail panel and shareable links */
  row?: number
  query: Query
  mode: 'table' | 'sql'
  sql?: string
}

export interface DataStudioFeatures {
  /** column statistics histograms */
  stats?: boolean
  search?: boolean
  filter?: boolean
  sql?: boolean
  /** show a partial-dataset notice */
  partialNote?: boolean
  /** show a preview-only notice */
  previewNote?: boolean
  /** show dataset info bar (rows/columns/size) below the toolbar */
  showInfo?: boolean
  /** show compatible libraries panel */
  showLibraries?: boolean
}
