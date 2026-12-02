/** All user-facing strings, overridable via the `labels` prop. Defaults match the official Hugging Face Data Studio wording. */
export interface DataStudioLabels {
  // ── toolbar ───────────────────────────────────────────────
  /** "Data" tab label */
  tabData: string
  /** "SQL Console" tab label */
  tabSql: string
  /** subset <select> aria-label */
  subsetLabel: string
  /** split <select> aria-label */
  splitLabel: string
  /** search input placeholder */
  searchPlaceholder: string
  /** search input aria-label */
  searchLabel: string
  /** `where` filter input placeholder */
  filterPlaceholder: string
  /** `where` filter input aria-label */
  filterLabel: string
  /** row count template; `{n}` is replaced with the number */
  rowsCount: string
  /** suffix appended to row count for partial datasets */
  partialSuffix: string
  // ── partial notices ───────────────────────────────────────
  /** shown when dataset >5GB or not natively Parquet */
  partialNote: string
  /** shown when only first-100-rows preview is available */
  previewNote: string
  // ── table ─────────────────────────────────────────────────
  loading: string
  empty: string
  errorTitle: string
  // ── pagination ────────────────────────────────────────────
  firstPage: string
  prevPage: string
  nextPage: string
  lastPage: string
  pageLabel: string
  prevPageText: string
  nextPageText: string
  // ── row detail ────────────────────────────────────────────
  /** row detail title; `{n}` is replaced with the row number */
  rowTitle: string
  close: string
  copyLink: string
  // ── cells ─────────────────────────────────────────────────
  nullValue: string
  noImage: string
  noAudio: string
  noVideo: string
  binaryValue: string
  /** truncated-cell badge */
  truncatedBadge: string
  /** truncated-cell tooltip */
  truncatedTitle: string
  /** missing-values tooltip; `{pct}` is replaced with the percentage */
  missingTitle: string
  /** PDF badge label */
  pdfBadge: string
  /** 3D mesh badge label */
  meshBadge: string
  /** Array badge label; `{shape}` is replaced with shape string like '64×64×3' */
  arrayBadge: string
  // ── column type badges ────────────────────────────────────
  /** shown in column header type pill for each feature type */
  columnTypeBadgeValue: string
  columnTypeBadgeClassLabel: string
  columnTypeBadgeImage: string
  columnTypeBadgeAudio: string
  columnTypeBadgeVideo: string
  columnTypeBadgeSequence: string
  columnTypeBadgeList: string
  columnTypeBadgeLargeList: string
  columnTypeBadgeTranslation: string
  columnTypeBadgeArray: string
  columnTypeBadgePdf: string
  columnTypeBadgeMesh: string
  columnTypeBadgeStruct: string
  columnTypeBadgeUnknown: string
  // ── panels ────────────────────────────────────────────────
  croissantTitle: string
  infoTitle: string
  sizeTitle: string
  compatibleLibrariesTitle: string
  // ── SQL console ───────────────────────────────────────────
  sqlLoading: string
  sqlRunning: string
  sqlPreview: string
  sqlCount: string
  /** "Top values" example */
  sqlTopValues: string
  sqlTableHint: string
  /** result summary; `{rows}` and `{ms}` are replaced with numbers */
  sqlResultMeta: string
  sqlTruncated: string
  sqlDownloadCsv: string
  sqlDownloadParquet: string
  sqlCopyLink: string
  sqlAriaLabel: string
  /** rows template; `{n}` is replaced with the number */
  sqlRows: string
  sqlRunShortcut: string
}

export const DEFAULT_LABELS: DataStudioLabels = {
  tabData: 'Data',
  tabSql: 'SQL Console',
  subsetLabel: 'Subset',
  splitLabel: 'Split',
  searchPlaceholder: 'Search this dataset',
  searchLabel: 'Search',
  filterPlaceholder: 'Filter, e.g. "label"=1 AND "len">20',
  filterLabel: 'Filter',
  rowsCount: '{n} rows',
  partialSuffix: '· partial',
  partialNote:
    'This dataset is larger than 5GB or not natively in Parquet format; only the first 5GB are supported for sorting, filtering and search.',
  previewNote: 'Only the first 100 rows are shown for this dataset.',
  loading: 'Loading…',
  empty: 'No rows',
  errorTitle: 'Error',
  firstPage: 'First page',
  prevPage: 'Previous',
  nextPage: 'Next',
  lastPage: 'Last page',
  pageLabel: 'Page',
  prevPageText: '‹ Previous',
  nextPageText: 'Next ›',
  rowTitle: 'Row {n}',
  close: 'Close',
  copyLink: 'Copy link',
  nullValue: 'null',
  noImage: 'no image',
  noAudio: 'no audio',
  noVideo: 'no video',
  binaryValue: 'binary',
  truncatedBadge: 'truncated',
  truncatedTitle: 'Content too long, truncated by the backend',
  missingTitle: '{pct}% missing',
  pdfBadge: 'PDF',
  meshBadge: '3D',
  arrayBadge: '[{shape}]',
  columnTypeBadgeValue: '{dtype}',
  columnTypeBadgeClassLabel: 'ClassLabel',
  columnTypeBadgeImage: 'Image',
  columnTypeBadgeAudio: 'Audio',
  columnTypeBadgeVideo: 'Video',
  columnTypeBadgeSequence: 'Sequence',
  columnTypeBadgeList: 'List',
  columnTypeBadgeLargeList: 'LargeList',
  columnTypeBadgeTranslation: 'Translation',
  columnTypeBadgeArray: 'Array',
  columnTypeBadgePdf: 'Pdf',
  columnTypeBadgeMesh: 'Mesh',
  columnTypeBadgeStruct: 'struct',
  columnTypeBadgeUnknown: 'unknown',
  croissantTitle: 'Croissant metadata',
  infoTitle: 'Dataset info',
  sizeTitle: 'Dataset size',
  compatibleLibrariesTitle: 'Use this dataset',
  sqlLoading: 'Loading SQL engine…',
  sqlRunning: 'Running…',
  sqlPreview: 'Preview',
  sqlCount: 'Count',
  sqlTopValues: 'Top values',
  sqlTableHint: 'Table name: data',
  sqlResultMeta: '{rows} rows · {ms} ms',
  sqlTruncated: '(truncated)',
  sqlDownloadCsv: 'Download CSV',
  sqlDownloadParquet: 'Download Parquet',
  sqlCopyLink: 'Copy link',
  sqlAriaLabel: 'SQL query',
  sqlRows: '{n} rows',
  sqlRunShortcut: 'Run (⌘/Ctrl+Enter)',
}

/** `{key}` interpolation */
export function format(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_m, k: string) => String(vars[k] ?? ''))
}
