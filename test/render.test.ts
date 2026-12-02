import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, unmount, flushSync } from 'svelte'
import DataStudio from '../src/lib/components/DataStudio.svelte'
import { toBars } from '../src/lib/core/stats'
import { isSortable } from '../src/lib/core/source'
import { cellKind } from '../src/lib/core/cells'
import { ViewerClient } from '../src/lib/core/client'

// ── Shared helpers ────────────────────────────────────────────────────────────

const FEATURES_BASIC = [
  { feature_idx: 0, name: 'text', type: { _type: 'Value', dtype: 'string' } },
  { feature_idx: 1, name: 'label', type: { _type: 'ClassLabel', names: ['neg', 'pos'] } },
  { feature_idx: 2, name: 'score', type: { _type: 'Value', dtype: 'float64' } },
]

function json(o: unknown): Response {
  return new Response(JSON.stringify(o), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })
}

function makeRows(start: number, count: number) {
  return Array.from({ length: count }, (_, i) => ({
    row_idx: start + i,
    row: { text: `row-${start + i}`, label: (start + i) % 2, score: Math.random() },
    truncated_cells: [],
  }))
}

function rowsResp(rows: ReturnType<typeof makeRows>, total = 500) {
  return json({ features: FEATURES_BASIC, rows, num_rows_total: total, num_rows_per_page: 100, partial: false })
}

function makeFetch(overrides: Record<string, unknown> = {}) {
  return vi.fn(async (url: string) => {
    const u = new URL(url)
    const ep = u.pathname.replace(/^\//, '')
    if (ep === 'is-valid') return json({ preview: true, viewer: true, search: true, filter: true, statistics: true })
    if (ep === 'splits') return json({ splits: [{ dataset: 'd', config: 'default', split: 'train' }] })
    if (ep === 'statistics') return json({ num_examples: 500, statistics: [] })
    if (ep === 'parquet') return json({ parquet_files: [], pending: [], failed: [] })
    if (ep === 'first-rows') return rowsResp(makeRows(0, 100))
    if (ep === 'rows') {
      const offset = parseInt(u.searchParams.get('offset') ?? '0', 10)
      const length = parseInt(u.searchParams.get('length') ?? '100', 10)
      const key = `rows:${offset}:${length}`
      if (overrides[key]) return json(overrides[key])
      return rowsResp(makeRows(offset, Math.min(100, length)))
    }
    return json({})
  })
}

async function flush(ms = 80) {
  await new Promise(r => setTimeout(r, ms))
  flushSync()
}

// ── toBars unit tests ─────────────────────────────────────────────────────────

describe('toBars', () => {
  it('returns empty bars (not undefined) for float column with no stats at all', () => {
    // toBars returns {bars:[], nan:0} (not undefined) for a float column with no histogram.
    // The nan bar can still be rendered if nan>0; here nan=0 so visually empty but not undefined.
    const result = toBars({
      column_name: 'x',
      column_type: 'float',
      column_statistics: {},
    }, undefined)
    // Returns {bars:[], nan:0} — column type is recognised, nothing renderable
    expect(result).toBeDefined()
    expect(result!.bars).toHaveLength(0)
    expect(result!.nan).toBe(0)
  })

  it('returns empty bars for string_text column', () => {
    const result = toBars({
      column_name: 'text',
      column_type: 'string_text',
      column_statistics: { nan_proportion: 0.05, nan_count: 5, no_label_count: 0, no_label_proportion: 0 },
    }, undefined)
    expect(result).toBeDefined()
    expect(result!.bars).toHaveLength(0)
    expect(result!.nan).toBeCloseTo(0.05)
  })

  it('returns empty bars for image column (only nan)', () => {
    const result = toBars({ column_name: 'img', column_type: 'image', column_statistics: { nan_proportion: 0.1 } }, undefined)
    expect(result).toBeDefined()
    expect(result!.bars).toHaveLength(0)
    expect(result!.nan).toBeCloseTo(0.1)
  })

  it('returns empty bars for audio column', () => {
    const result = toBars({ column_name: 'aud', column_type: 'audio', column_statistics: { nan_proportion: 0 } }, undefined)
    expect(result!.bars).toHaveLength(0)
  })

  it('returns empty bars for video column', () => {
    const result = toBars({ column_name: 'vid', column_type: 'video', column_statistics: { nan_proportion: 0.02 } }, undefined)
    expect(result!.bars).toHaveLength(0)
  })

  it('returns numeric histogram bars for float column', () => {
    const result = toBars({
      column_name: 'score',
      column_type: 'float',
      column_statistics: {
        nan_proportion: 0,
        histogram: { hist: [10, 20, 30], bin_edges: [0, 1, 2, 3] },
      },
    }, undefined)
    expect(result!.bars).toHaveLength(3)
    expect(result!.bars[0]!.count).toBe(10)
    expect(result!.bars[1]!.filter).toBeDefined()
    // last bar uses <= not <
    expect(result!.bars[2]!.filter!.where).toContain('<=')
    expect(result!.bars[0]!.filter!.where).toContain('<')
  })

  it('returns integer histogram bars for int column', () => {
    const result = toBars({
      column_name: 'n',
      column_type: 'int',
      column_statistics: {
        nan_proportion: 0,
        histogram: { hist: [5, 15], bin_edges: [0, 5, 10] },
      },
    }, undefined)
    expect(result!.bars).toHaveLength(2)
    expect(result!.bars[0]!.label).toBe('0 – 5')
  })

  it('returns frequency bars for class_label column', () => {
    const feature = { feature_idx: 0, name: 'label', type: { _type: 'ClassLabel', names: ['neg', 'pos'] } }
    const result = toBars({
      column_name: 'label',
      column_type: 'class_label',
      column_statistics: {
        nan_proportion: 0,
        nan_count: 0,
        no_label_count: 0,
        no_label_proportion: 0,
        n_unique: 2,
        frequencies: { neg: 100, pos: 80 },
      },
    }, feature as any)
    expect(result!.bars).toHaveLength(2)
    expect(result!.bars[0]!.label).toBe('neg')
    expect(result!.bars[0]!.filter!.where).toContain('"label"=0')
    expect(result!.bars[1]!.filter!.where).toContain('"label"=1')
  })

  it('returns frequency bars for bool column', () => {
    const result = toBars({
      column_name: 'flag',
      column_type: 'bool',
      column_statistics: {
        nan_proportion: 0,
        frequencies: { True: 60, False: 40 },
      },
    }, undefined)
    expect(result!.bars).toHaveLength(2)
    expect(result!.bars[0]!.filter!.where).toMatch(/true|false/)
  })

  it('returns frequency bars for string_label column', () => {
    const result = toBars({
      column_name: 'cat',
      column_type: 'string_label',
      column_statistics: {
        nan_proportion: 0,
        nan_count: 0,
        no_label_count: 0,
        no_label_proportion: 0,
        n_unique: 3,
        frequencies: { a: 30, b: 20, c: 10 },
      },
    }, undefined)
    expect(result!.bars).toHaveLength(3)
    expect(result!.bars[0]!.filter!.where).toContain("'a'")
  })

  it('returns datetime histogram (display only, no filters)', () => {
    const result = toBars({
      column_name: 'ts',
      column_type: 'datetime',
      column_statistics: {
        nan_proportion: 0,
        histogram: {
          hist: [5, 10],
          bin_edges: ['2024-01-01T00:00:00', '2024-06-01T00:00:00', '2025-01-01T00:00:00'],
        },
      },
    }, undefined)
    expect(result!.bars).toHaveLength(2)
    // No click filter for datetime
    expect(result!.bars[0]!.filter).toBeUndefined()
    expect(result!.bars[0]!.label).toContain('2024')
  })

  it('returns list length histogram (display only, no filters)', () => {
    const result = toBars({
      column_name: 'tokens',
      column_type: 'list',
      column_statistics: {
        nan_proportion: 0,
        histogram: { hist: [3, 7, 2], bin_edges: [0, 10, 20, 30] },
      },
    }, undefined)
    expect(result!.bars).toHaveLength(3)
    expect(result!.bars[0]!.filter).toBeUndefined()
  })

  it('returns empty bars and nan=0 for float column with no histogram data', () => {
    const result = toBars({
      column_name: 'x',
      column_type: 'float',
      column_statistics: { nan_proportion: 0.3 },
    }, undefined)
    // toBars returns {bars:[], nan} for float with no histogram (shows only the nan bar)
    expect(result!.bars).toHaveLength(0)
    expect(result!.nan).toBeCloseTo(0.3)
  })

  it('limits class_label bars to 12', () => {
    const freqs: Record<string, number> = {}
    for (let i = 0; i < 20; i++) freqs[`cls${i}`] = 20 - i
    const result = toBars({
      column_name: 'c',
      column_type: 'class_label',
      column_statistics: { nan_proportion: 0, nan_count: 0, no_label_count: 0, no_label_proportion: 0, n_unique: 20, frequencies: freqs },
    }, undefined)
    expect(result!.bars.length).toBeLessThanOrEqual(12)
  })
})

// ── isSortable unit tests ─────────────────────────────────────────────────────

describe('isSortable', () => {
  it('ClassLabel is sortable', () => {
    expect(isSortable({ _type: 'ClassLabel', names: ['a', 'b'] })).toBe(true)
  })
  it('Value string is sortable', () => {
    expect(isSortable({ _type: 'Value', dtype: 'string' })).toBe(true)
  })
  it('Value int64 is sortable', () => {
    expect(isSortable({ _type: 'Value', dtype: 'int64' })).toBe(true)
  })
  it('Value float64 is sortable', () => {
    expect(isSortable({ _type: 'Value', dtype: 'float64' })).toBe(true)
  })
  it('Value bool is sortable', () => {
    expect(isSortable({ _type: 'Value', dtype: 'bool' })).toBe(true)
  })
  it('Value binary is NOT sortable', () => {
    expect(isSortable({ _type: 'Value', dtype: 'binary' })).toBe(false)
  })
  it('Value large_binary is NOT sortable', () => {
    expect(isSortable({ _type: 'Value', dtype: 'large_binary' })).toBe(false)
  })
  it('Value timestamp is NOT sortable', () => {
    expect(isSortable({ _type: 'Value', dtype: 'timestamp[ns]' })).toBe(false)
  })
  it('Value date32 is NOT sortable', () => {
    expect(isSortable({ _type: 'Value', dtype: 'date32' })).toBe(false)
  })
  it('Value duration is NOT sortable', () => {
    expect(isSortable({ _type: 'Value', dtype: 'duration[s]' })).toBe(false)
  })
  it('Image is NOT sortable', () => {
    expect(isSortable({ _type: 'Image' })).toBe(false)
  })
  it('Sequence is NOT sortable', () => {
    expect(isSortable({ _type: 'Sequence', feature: { _type: 'Value', dtype: 'int32' } })).toBe(false)
  })
  it('Array is falsy', () => {
    expect(isSortable([])).toBe(false)
  })
  it('null is falsy', () => {
    expect(isSortable(null)).toBe(false)
  })
})

// ── cellKind unit tests ───────────────────────────────────────────────────────

describe('cellKind', () => {
  it('string → text', () => { expect(cellKind({ _type: 'Value', dtype: 'string' })).toBe('text') })
  it('int64 → number', () => { expect(cellKind({ _type: 'Value', dtype: 'int64' })).toBe('number') })
  it('float64 → number', () => { expect(cellKind({ _type: 'Value', dtype: 'float64' })).toBe('number') })
  it('bool → bool', () => { expect(cellKind({ _type: 'Value', dtype: 'bool' })).toBe('bool') })
  it('binary → binary', () => { expect(cellKind({ _type: 'Value', dtype: 'binary' })).toBe('binary') })
  it('ClassLabel → label', () => { expect(cellKind({ _type: 'ClassLabel', names: [] })).toBe('label') })
  it('Image → image', () => { expect(cellKind({ _type: 'Image' })).toBe('image') })
  it('Audio → audio', () => { expect(cellKind({ _type: 'Audio' })).toBe('audio') })
  it('Video → video', () => { expect(cellKind({ _type: 'Video' })).toBe('video') })
  it('Sequence → nested', () => { expect(cellKind({ _type: 'Sequence' })).toBe('nested') })
  it('List → nested', () => { expect(cellKind({ _type: 'List' })).toBe('nested') })
  it('LargeList → nested', () => { expect(cellKind({ _type: 'LargeList' })).toBe('nested') })
  it('Array2D → array', () => { expect(cellKind({ _type: 'Array2D', shape: [32, 32], dtype: 'uint8' })).toBe('array') })
  it('Array3D → array', () => { expect(cellKind({ _type: 'Array3D', shape: [64, 64, 3], dtype: 'uint8' })).toBe('array') })
  it('Array5D → array', () => { expect(cellKind({ _type: 'Array5D', shape: [1, 2, 3, 4, 5], dtype: 'float32' })).toBe('array') })
  it('Translation → translation', () => { expect(cellKind({ _type: 'Translation', languages: ['en', 'fr'] })).toBe('translation') })
  it('TranslationVariableLanguages → translation', () => { expect(cellKind({ _type: 'TranslationVariableLanguages' })).toBe('translation') })
  it('Pdf → pdf', () => { expect(cellKind({ _type: 'Pdf' })).toBe('pdf') })
  it('Mesh → mesh', () => { expect(cellKind({ _type: 'Mesh' })).toBe('mesh') })
  it('plain object (struct) → nested', () => { expect(cellKind({ en: { _type: 'Value', dtype: 'string' } })).toBe('nested') })
  it('array → nested', () => { expect(cellKind([{ _type: 'Value', dtype: 'string' }])).toBe('nested') })
  it('null → text', () => { expect(cellKind(null)).toBe('text') })
})

// ── ViewerClient unit tests ───────────────────────────────────────────────────

describe('ViewerClient', () => {
  it('croissantCrumbs uses /croissant-crumbs endpoint', async () => {
    const mockFetch = vi.fn(async () => json({ '@context': {}, '@type': 'Dataset', name: 'test' }))
    const client = new ViewerClient({ endpoint: 'http://x', fetch: mockFetch })
    await client.croissantCrumbs('test/ds')
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('/croissant-crumbs'),
      expect.any(Object),
    )
  })

  it('parquet without split uses config-level endpoint', async () => {
    const mockFetch = vi.fn(async () => json({ parquet_files: [], pending: [], failed: [] }))
    const client = new ViewerClient({ endpoint: 'http://x', fetch: mockFetch })
    await client.parquet('test/ds', 'default')
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('/parquet'),
      expect.any(Object),
    )
    expect(mockFetch).toHaveBeenCalledWith(
      expect.not.stringContaining('split='),
      expect.any(Object),
    )
  })

  it('parquet with split includes split param', async () => {
    const mockFetch = vi.fn(async () => json({ parquet_files: [], pending: [], failed: [] }))
    const client = new ViewerClient({ endpoint: 'http://x', fetch: mockFetch })
    await client.parquet('test/ds', 'default', 'train')
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('split=train'),
      expect.any(Object),
    )
  })

  it('compatibleLibraries uses /compatible-libraries endpoint', async () => {
    const mockFetch = vi.fn(async () => json({ libraries: [] }))
    const client = new ViewerClient({ endpoint: 'http://x', fetch: mockFetch })
    await client.compatibleLibraries('test/ds')
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('/compatible-libraries'),
      expect.any(Object),
    )
  })

  it('hubCache uses /hub-cache endpoint', async () => {
    const mockFetch = vi.fn(async () => json({ preview: true, viewer: true, tags: [], cache_exists: true }))
    const client = new ViewerClient({ endpoint: 'http://x', fetch: mockFetch })
    await client.hubCache('test/ds')
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('/hub-cache'),
      expect.any(Object),
    )
  })

  it('retries on 5xx and succeeds on second attempt', async () => {
    let calls = 0
    const mockFetch = vi.fn(async () => {
      calls++
      if (calls === 1) return new Response('error', { status: 500 })
      return json({ splits: [] })
    })
    const client = new ViewerClient({ endpoint: 'http://x', fetch: mockFetch, retries: 1 })
    const result = await client.splits('test/ds')
    expect(result).toEqual({ splits: [] })
    expect(calls).toBe(2)
  })

  it('does not retry on 404', async () => {
    let calls = 0
    const mockFetch = vi.fn(async () => {
      calls++
      return new Response(JSON.stringify({ error: 'not found' }), { status: 404, headers: { 'content-type': 'application/json' } })
    })
    const client = new ViewerClient({ endpoint: 'http://x', fetch: mockFetch, retries: 2 })
    await expect(client.splits('test/ds')).rejects.toThrow()
    expect(calls).toBe(1)
  })

  it('deduplicates inflight requests for same URL', async () => {
    let calls = 0
    let resolve!: (v: Response) => void
    const p = new Promise<Response>(r => { resolve = r })
    const mockFetch = vi.fn(async () => { calls++; return p })
    const client = new ViewerClient({ endpoint: 'http://x', fetch: mockFetch })
    // Fire three concurrent requests for the same URL
    const [a, b, c] = [
      client.splits('test/ds'),
      client.splits('test/ds'),
      client.splits('test/ds'),
    ]
    resolve(json({ splits: [] }))
    await Promise.all([a, b, c])
    expect(calls).toBe(1)
  })
})

// ── DataStudio component tests ────────────────────────────────────────────────

describe('DataStudio render', () => {
  let target: HTMLDivElement

  beforeEach(() => {
    target = document.createElement('div')
    document.body.appendChild(target)
  })

  afterEach(() => {
    target.remove()
  })

  it('mounts without error and shows toolbar + rows', async () => {
    ;(globalThis as any).fetch = makeFetch()
    const app = mount(DataStudio, { target, props: { endpoint: 'http://x', dataset: 'd' } })
    await flush()
    expect(target.innerHTML).toContain('ds-root')
    expect(target.innerHTML).toContain('SQL Console')
    expect(target.innerHTML).toContain('row-0')
    expect(target.innerHTML).toContain('500 rows')
    await unmount(app)
  })

  it('truncated cell shows the truncated badge', async () => {
    ;(globalThis as any).fetch = vi.fn(async (url: string) => {
      const ep = new URL(url).pathname.replace(/^\//, '')
      if (ep === 'is-valid') return json({ preview: true, viewer: true, search: true, filter: true, statistics: true })
      if (ep === 'splits') return json({ splits: [{ dataset: 'd', config: 'default', split: 'train' }] })
      if (ep === 'statistics') return json({ num_examples: 1, statistics: [] })
      if (ep === 'first-rows' || ep === 'rows') {
        return json({
          features: [{ feature_idx: 0, name: 'text', type: { _type: 'Value', dtype: 'string' } }],
          rows: [{ row_idx: 0, row: { text: 'long content...' }, truncated_cells: ['text'] }],
          num_rows_total: 1, num_rows_per_page: 100, partial: false,
        })
      }
      return json({})
    })
    const app = mount(DataStudio, { target, props: { endpoint: 'http://x', dataset: 'd' } })
    await flush()
    expect(target.innerHTML).toContain('truncated')
    await unmount(app)
  })

  it('preview-only mode: shows banner, hides search/filter', async () => {
    ;(globalThis as any).fetch = vi.fn(async (url: string) => {
      const ep = new URL(url).pathname.replace(/^\//, '')
      // viewer=false, preview=true → previewOnly mode
      if (ep === 'is-valid') return json({ preview: true, viewer: false, search: false, filter: false, statistics: false })
      if (ep === 'splits') return json({ splits: [{ dataset: 'd', config: 'default', split: 'train' }] })
      if (ep === 'first-rows') return json({ features: [{ feature_idx: 0, name: 'text', type: { _type: 'Value', dtype: 'string' } }], rows: [{ row_idx: 0, row: { text: 'preview row' }, truncated_cells: [] }], num_rows_total: 1, num_rows_per_page: 100, partial: false })
      return json({})
    })
    const app = mount(DataStudio, { target, props: { endpoint: 'http://x', dataset: 'd' } })
    await flush()
    expect(target.innerHTML).toContain('Only the first 100 rows')
    // No search input in preview mode
    expect(target.querySelectorAll('input[type="search"]').length).toBe(0)
    await unmount(app)
  })
})

// ── Cross-page row detail tests ───────────────────────────────────────────────

describe('Cross-page row detail', () => {
  let target: HTMLDivElement

  beforeEach(() => {
    target = document.createElement('div')
    document.body.appendChild(target)
  })

  afterEach(() => { target.remove() })

  it('fetches row via client.row() when row is not on current page', async () => {
    const detailRowResp = {
      features: FEATURES_BASIC,
      rows: [{ row_idx: 500, row: { text: 'detail-row-500', label: 1, score: 0.9 }, truncated_cells: [] }],
      num_rows_total: 1000, num_rows_per_page: 100, partial: false,
    }
    ;(globalThis as any).fetch = makeFetch({ 'rows:500:1': detailRowResp })
    const app = mount(DataStudio, {
      target,
      props: { endpoint: 'http://x', dataset: 'd', state: { page: 2, row: 500, query: { search: '', where: '' }, mode: 'table' } },
    })
    await flush(150)
    expect(target.innerHTML).toContain('ds-detail')
    expect(target.innerHTML).toContain('detail-row-500')
    await unmount(app)
  })

  it('shows loading state during cross-page row fetch', async () => {
    // Row 950 is on page 9 (rows 900–999). We stay on page 2 (rows 200–299).
    // After page 2 loads, row 950 is not found → triggers single-row fetch which hangs.
    let resolveRow!: (v: Response) => void
    const rowPromise = new Promise<Response>(r => { resolveRow = r })
    ;(globalThis as any).fetch = vi.fn(async (url: string) => {
      const u = new URL(url)
      const ep = u.pathname.replace(/^\//, '')
      const params = u.searchParams
      if (ep === 'is-valid') return json({ preview: true, viewer: true, search: true, filter: true, statistics: true })
      if (ep === 'splits') return json({ splits: [{ dataset: 'd', config: 'default', split: 'train' }] })
      if (ep === 'statistics') return json({ num_examples: 1000, statistics: [] })
      if (ep === 'parquet') return json({ parquet_files: [], pending: [], failed: [] })
      // Single-row fetch (length=1) hangs until we resolve
      if (ep === 'rows' && params.get('length') === '1') return rowPromise
      return rowsResp(makeRows(parseInt(params.get('offset') ?? '0', 10), 100), 1000)
    })
    const app = mount(DataStudio, {
      target,
      props: {
        endpoint: 'http://x',
        dataset: 'd',
        // Page 2, row 950 → row not on page 2 → triggers single-row fetch
        state: { page: 2, row: 950, query: { search: '', where: '' }, mode: 'table' },
      },
    })
    // Wait for page 2 to load but not for the detail row
    await flush(80)
    // The detail panel container should be visible (loading state)
    expect(target.innerHTML).toContain('ds-detail')
    // The loading skeleton should appear while waiting for the cross-page fetch
    // Check either 'Loading' text or the detail-loading container
    const hasLoading = target.innerHTML.includes('Loading') || target.innerHTML.includes('ds-detail-loading')
    expect(hasLoading).toBe(true)
    // Resolve the pending row fetch
    resolveRow(json({
      features: FEATURES_BASIC,
      rows: [{ row_idx: 950, row: { text: 'async-row-950', label: 0, score: 0.5 }, truncated_cells: [] }],
      num_rows_total: 1000, num_rows_per_page: 100, partial: false,
    }))
    await flush(80)
    expect(target.innerHTML).toContain('async-row-950')
    await unmount(app)
  })

  it('row on current page does NOT trigger extra fetch', async () => {
    const fetchMock = makeFetch()
    ;(globalThis as any).fetch = fetchMock
    const app = mount(DataStudio, {
      target,
      props: { endpoint: 'http://x', dataset: 'd', state: { page: 0, row: 5, query: { search: '', where: '' }, mode: 'table' } },
    })
    await flush(120)
    const singleRowCalls = fetchMock.mock.calls.filter(([url]) => {
      const u = new URL(url as string)
      return u.pathname.endsWith('/rows') && u.searchParams.get('length') === '1'
    })
    expect(singleRowCalls.length).toBe(0)
    expect(target.innerHTML).toContain('ds-detail')
    expect(target.innerHTML).toContain('row-5')
    await unmount(app)
  })
})

// ── SQL Console tests ─────────────────────────────────────────────────────────

describe('SQL Console copy link', () => {
  let target: HTMLDivElement

  beforeEach(() => {
    target = document.createElement('div')
    document.body.appendChild(target)
    Object.defineProperty(navigator, 'clipboard', {
      writable: true,
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
    })
    Object.defineProperty(globalThis, 'location', {
      writable: true,
      value: { origin: 'http://localhost', pathname: '/', search: '', hash: '' },
    })
  })

  afterEach(() => { target.remove() })

  it('SQL Console renders copy link button after lazy load', async () => {
    ;(globalThis as any).fetch = makeFetch()
    const app = mount(DataStudio, { target, props: { endpoint: 'http://x', dataset: 'd' } })
    await flush()
    const sqlTab = Array.from(target.querySelectorAll('button[role="tab"]'))
      .find(b => b.textContent?.includes('SQL')) as HTMLButtonElement | undefined
    expect(sqlTab).toBeTruthy()
    sqlTab!.click()
    await flush(100)
    const copyBtn = Array.from(target.querySelectorAll('button'))
      .find(b => b.textContent?.includes('Copy link'))
    expect(copyBtn).toBeTruthy()
    await unmount(app)
  })

  it('copy link writes URL with ?sql= to clipboard', async () => {
    ;(globalThis as any).fetch = makeFetch()
    const app = mount(DataStudio, { target, props: { endpoint: 'http://x', dataset: 'd', syncUrl: false } })
    await flush()
    const sqlTab = Array.from(target.querySelectorAll('button[role="tab"]'))
      .find(b => b.textContent?.includes('SQL')) as HTMLButtonElement | undefined
    sqlTab!.click()
    await flush(100)
    const copyBtn = Array.from(target.querySelectorAll('button'))
      .find(b => b.textContent?.includes('Copy link')) as HTMLButtonElement | undefined
    expect(copyBtn).toBeTruthy()
    copyBtn!.click()
    await flush(20)
    const writeText = navigator.clipboard.writeText as ReturnType<typeof vi.fn>
    expect(writeText).toHaveBeenCalled()
    const calls = writeText.mock.calls
    expect(calls.length).toBeGreaterThan(0)
    const writtenUrl = (calls[0] as [string])[0]
    expect(writtenUrl).toContain('sql=')
    await unmount(app)
  })
})

// ── Parquet pending/failed tests ──────────────────────────────────────────────

describe('Parquet pending/failed', () => {
  let target: HTMLDivElement

  beforeEach(() => {
    target = document.createElement('div')
    document.body.appendChild(target)
  })

  afterEach(() => { target.remove() })

  it('shows pending notice in SQL tab when parquet is processing', async () => {
    ;(globalThis as any).fetch = vi.fn(async (url: string) => {
      const ep = new URL(url).pathname.replace(/^\//, '')
      if (ep === 'is-valid') return json({ preview: true, viewer: true, search: true, filter: true, statistics: true })
      if (ep === 'splits') return json({ splits: [{ dataset: 'd', config: 'default', split: 'train' }] })
      if (ep === 'parquet') return json({ parquet_files: [], pending: [{ dataset: 'd', config: 'default', split: 'train' }], failed: [] })
      if (ep === 'first-rows') return rowsResp(makeRows(0, 10), 10)
      if (ep === 'statistics') return json({ num_examples: 10, statistics: [] })
      return json({})
    })
    const app = mount(DataStudio, { target, props: { endpoint: 'http://x', dataset: 'd' } })
    await flush()
    // Open SQL tab
    const sqlTab = Array.from(target.querySelectorAll('button[role="tab"]'))
      .find(b => b.textContent?.includes('SQL')) as HTMLButtonElement | undefined
    sqlTab!.click()
    await flush(100)
    expect(target.innerHTML).toContain('being processed')
    await unmount(app)
  })

  it('shows error notice in SQL tab when parquet conversion failed', async () => {
    ;(globalThis as any).fetch = vi.fn(async (url: string) => {
      const ep = new URL(url).pathname.replace(/^\//, '')
      if (ep === 'is-valid') return json({ preview: true, viewer: true, search: true, filter: true, statistics: true })
      if (ep === 'splits') return json({ splits: [{ dataset: 'd', config: 'default', split: 'train' }] })
      if (ep === 'parquet') return json({ parquet_files: [], pending: [], failed: [{ dataset: 'd', config: 'default', split: 'train', error: 'conversion error' }] })
      if (ep === 'first-rows') return rowsResp(makeRows(0, 10), 10)
      if (ep === 'statistics') return json({ num_examples: 10, statistics: [] })
      return json({})
    })
    const app = mount(DataStudio, { target, props: { endpoint: 'http://x', dataset: 'd' } })
    await flush()
    const sqlTab = Array.from(target.querySelectorAll('button[role="tab"]'))
      .find(b => b.textContent?.includes('SQL')) as HTMLButtonElement | undefined
    sqlTab!.click()
    await flush(100)
    expect(target.innerHTML).toContain('Parquet conversion failed')
    await unmount(app)
  })
})

// ── Statistics failure isolation ──────────────────────────────────────────────

describe('Statistics failure isolation', () => {
  let target: HTMLDivElement

  beforeEach(() => {
    target = document.createElement('div')
    document.body.appendChild(target)
  })

  afterEach(() => { target.remove() })

  it('stats failure does not block table render', async () => {
    ;(globalThis as any).fetch = vi.fn(async (url: string) => {
      const ep = new URL(url).pathname.replace(/^\//, '')
      if (ep === 'is-valid') return json({ preview: true, viewer: true, search: true, filter: true, statistics: true })
      if (ep === 'splits') return json({ splits: [{ dataset: 'd', config: 'default', split: 'train' }] })
      if (ep === 'statistics') return new Response('error', { status: 500 })
      if (ep === 'first-rows' || ep === 'rows') return rowsResp(makeRows(0, 10), 10)
      return json({})
    })
    const app = mount(DataStudio, { target, props: { endpoint: 'http://x', dataset: 'd' } })
    await flush()
    expect(target.innerHTML).toContain('row-0')
    // No stats-related error message visible
    const errors = target.querySelectorAll('.ds-error')
    for (const e of errors) {
      expect(e.textContent).not.toContain('500')
    }
    await unmount(app)
  })
})

// ── Page input validation ─────────────────────────────────────────────────────

describe('Page input validation', () => {
  let target: HTMLDivElement

  beforeEach(() => {
    target = document.createElement('div')
    document.body.appendChild(target)
  })

  afterEach(() => { target.remove() })

  it('page input shows current page (1-based)', async () => {
    ;(globalThis as any).fetch = makeFetch()
    const app = mount(DataStudio, { target, props: { endpoint: 'http://x', dataset: 'd' } })
    await flush()
    const pageInput = target.querySelector('.ds-page') as HTMLInputElement | null
    expect(pageInput).toBeTruthy()
    expect(pageInput!.value).toBe('1')
    await unmount(app)
  })

  it('page input has correct max attribute', async () => {
    ;(globalThis as any).fetch = makeFetch()
    const app = mount(DataStudio, { target, props: { endpoint: 'http://x', dataset: 'd' } })
    await flush()
    const pageInput = target.querySelector('.ds-page') as HTMLInputElement | null
    // 500 rows / 100 per page = 5 pages
    expect(pageInput!.max).toBe('5')
    await unmount(app)
  })
})
