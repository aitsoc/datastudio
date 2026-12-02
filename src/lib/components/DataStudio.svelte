<script lang="ts">
  import { onDestroy, untrack } from 'svelte'
  import { PAGE_SIZE, ViewerClient } from '../core/client'
  import { QuerySource, type LoadedPage, type Target } from '../core/source'
  import { createStudioState } from '../core/state'
  import { DEFAULT_LABELS, format, type DataStudioLabels } from '../core/strings'
  import { DEFAULT_SQL } from '../core/constants'
  import type { SqlEngineProp } from './SqlConsole.svelte'
  import type { ColumnFilter } from '../core/stats'
  import type {
    DataStudioFeatures,
    Feature,
    IsValidResponse,
    ParquetPendingEntry,
    ParquetFailedEntry,
    SplitInfo,
    StatisticsResponse,
    StudioState,
    ViewerRow,
  } from '../core/types'
  import DataTable from './DataTable.svelte'
  import RowDetail from './RowDetail.svelte'
  import DatasetInfo from './DatasetInfo.svelte'
  import CompatibleLibraries from './CompatibleLibraries.svelte'
  import '../styles.css'

  // SQL console pulls DuckDB-WASM; lazy-load to keep first paint light
  let SqlConsoleComp = $state<typeof import('./SqlConsole.svelte').default | undefined>(undefined)

  let {
    endpoint,
    dataset,
    token = undefined,
    config = undefined,
    split = undefined,
    height = 640,
    className = '',
    features = {},
    syncUrl = false,
    state: controlledState = undefined,
    onStateChange,
    onError,
    labels: labelOverrides = {},
    sqlEngine = undefined,
  }: {
    endpoint: string
    dataset: string
    token?: string
    config?: string
    split?: string
    height?: number | string
    className?: string
    features?: DataStudioFeatures
    syncUrl?: boolean
    state?: StudioState
    onStateChange?: (s: StudioState) => void
    onError?: (e: unknown) => void
    labels?: Partial<DataStudioLabels>
    sqlEngine?: SqlEngineProp
  } = $props()

  const feats = $derived({ stats: true, search: true, filter: true, sql: true, partialNote: true, previewNote: true, showInfo: true, showLibraries: false, ...features })
  const labels = $derived({ ...DEFAULT_LABELS, ...labelOverrides })
  const heightCss = $derived(typeof height === 'number' ? `${height}px` : height)

  // Svelte 5 $derived only recomputes when reactive dependencies (endpoint, token) actually change.
  // This is exactly the right primitive — stable across unrelated re-renders, refreshed on prop change.
  const client = $derived(new ViewerClient({ endpoint, token }))

  const studio = createStudioState({
    onStateChange: s => onStateChange?.(s),
    syncUrl: untrack(() => syncUrl),
    defaults: { config: untrack(() => config), split: untrack(() => split) },
  })

  // controlled mode
  $effect(() => { if (controlledState) studio.set(controlledState) })

  const st = $derived($studio)

  // attach popstate
  $effect(() => { const detach = studio.attachUrlListener(); return detach })

  // ── capabilities + splits ──────────────────────────────────────────────────
  let valid = $state<IsValidResponse | undefined>(undefined)
  let splits = $state<SplitInfo[]>([])
  let metaError = $state<string | undefined>(undefined)

  $effect(() => {
    const c = client
    const d = dataset
    let live = true
    metaError = undefined
    Promise.all([c.isValid(d).catch(() => undefined), c.splits(d)]).then(
      ([v, s]) => { if (live) { valid = v; splits = s.splits } },
      e => { if (live) { metaError = e instanceof Error ? e.message : String(e); onError?.(e) } },
    )
    return () => { live = false }
  })

  const configSel = $derived(st.config ?? splits[0]?.config)
  const splitSel = $derived(
    st.split ??
    splits.find(s => s.config === configSel && s.split === 'train')?.split ??
    splits.find(s => s.config === configSel)?.split,
  )
  const target = $derived<Target | undefined>(configSel && splitSel ? { dataset, config: configSel, split: splitSel } : undefined)
  const configs = $derived([...new Set(splits.map(s => s.config))])
  const splitNames = $derived(splits.filter(s => s.config === configSel).map(s => s.split))

  const previewOnly = $derived(!!valid && !valid.viewer && !!valid.preview)
  const canSearch = $derived(!previewOnly && feats.search && (valid?.search ?? true))
  const canFilter = $derived(!previewOnly && feats.filter && (valid?.filter ?? true))
  const canSort = $derived(!previewOnly)
  const canSql = $derived(!previewOnly && feats.sql && (valid?.viewer ?? true))
  const statsOk = $derived(!previewOnly && feats.stats && (valid?.statistics ?? true))

  // ── query source (LRU 6) ────────────────────────────────────────────────────
  const SOURCE_CACHE = 6
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  const sources = new Map<string, QuerySource>()

  const query = $derived(previewOnly ? { search: '', where: '' } : st.query)
  const page = $derived(previewOnly ? 0 : st.page)
  const queryKey = $derived(target ? JSON.stringify([target, query]) : '')

  const source = $derived.by(() => {
    if (!target || !queryKey) return undefined
    return untrack(() => {
      let s = sources.get(queryKey)
      if (s) sources.delete(queryKey)
      else s = new QuerySource(client, target, query)
      sources.set(queryKey, s)
      while (sources.size > SOURCE_CACHE) {
        const oldKey = sources.keys().next().value!
        const oldSource = sources.get(oldKey)
        oldSource?.abort() // cancel any in-flight requests for this source
        sources.delete(oldKey)
      }
      return s
    })
  })

  let loaded = $state<LoadedPage | undefined>(undefined)
  let loading = $state(false)
  let error = $state<string | undefined>(undefined)
  let total = $state(0)
  let partial = $state(false)
  let columns = $state<Feature[]>([])

  $effect(() => {
    const src = source
    const pg = page
    if (!src || st.mode !== 'table') return
    const ac = new AbortController()
    loading = true
    error = undefined
    src.page(pg, ac.signal).then(
      f => {
        if (!ac.signal.aborted) {
          loaded = f
          total = f.total
          partial = f.partial
          if (f.features.length) columns = f.features
          loading = false
        }
      },
      e => {
        if (ac.signal.aborted || (e as Error)?.name === 'AbortError') return
        error = e instanceof Error ? e.message : String(e)
        loading = false
        onError?.(e)
      },
    )
    return () => ac.abort()
  })

  const rows = $derived(loaded?.rows ?? [])
  const columnNames = $derived(columns.map(f => f.name))

  // ── statistics (whole split; parallel; never blocks first paint) ─────────────
  // stats load independently; failures are silent; partial success is progressive
  let stats = $state<StatisticsResponse | undefined>(undefined)
  let statsPartial = $state<StatisticsResponse | undefined>(undefined) // first batch if partial

  $effect(() => {
    stats = undefined
    statsPartial = undefined
    const t = target
    if (!t || !statsOk) return
    let live = true
    client.statistics(t.dataset, t.config, t.split).then(
      s => {
        if (!live) return
        stats = s
        statsPartial = undefined // full response arrived, discard partial
      },
      () => {
        // Statistics failure is intentionally silent — table remains usable
        if (live) {
          stats = statsPartial ?? undefined
          statsPartial = undefined
        }
      },
    )
    return () => { live = false }
  })

  // Use the best available stats: full first, then partial if still loading
  const statByCol = $derived.by(() => {
    const src = stats ?? statsPartial
    if (!src) return new Map<string, import('../core/types').ColumnStatistics>()
    return new Map(src.statistics.map(s => [s.column_name, s]))
  })

  // ── search (300ms debounce) + filter ────────────────────────────────────────
  // searchText / whereText are local display buffers: they mirror the committed query
  // but allow the user to type ahead before the debounce / Enter fires.
  // They must be $state (not $derived) because we write to them from event handlers.
  // We sync them back from the store on external changes (URL popstate, controlled mode).
  // eslint-disable-next-line svelte/prefer-writable-derived
  let searchText = $state(untrack(() => query.search))
  // eslint-disable-next-line svelte/prefer-writable-derived
  let whereText = $state(untrack(() => query.where))
  let colFilters = $state<Record<string, ColumnFilter>>({})

  // Keep the display buffers in sync when the store changes externally.
  $effect(() => { searchText = query.search })
  $effect(() => { whereText = query.where })

  let searchTimer: ReturnType<typeof setTimeout> | undefined
  function onSearchInput(v: string): void {
    searchText = v
    clearTimeout(searchTimer)
    if (v === query.search) return
    searchTimer = setTimeout(
      () => studio.update(s => ({ page: 0, row: undefined, query: { ...s.query, search: v } })),
      300,
    )
  }
  onDestroy(() => clearTimeout(searchTimer))

  function applyWhere(where: string): void {
    studio.update(s => ({ page: 0, row: undefined, query: { ...s.query, where } }))
  }

  /**
   * Bar-filter click: update both the colFilters record AND the where text box
   * so they stay in sync. Clicking an active bar deactivates it.
   */
  function onColumnFilter(column: string, f: ColumnFilter | undefined): void {
    const next = { ...colFilters }
    if (f) next[column] = f
    else delete next[column]
    colFilters = next
    const merged = Object.values(next).map(x => `(${x.where})`).join(' AND ')
    // Update the visible text box so it reflects the bar filter
    whereText = merged
    applyWhere(merged)
  }

  /**
   * Manual where entry (Enter key): clear bar highlights since the custom
   * SQL predicate may no longer correspond to any bar.
   */
  function onWhereSubmit(): void {
    const w = whereText.trim()
    colFilters = {}
    applyWhere(w)
  }

  function onSort(column: string): void {
    const cur = query.sort
    const direction =
      cur?.column === column
        ? cur.direction === 'ascending'
          ? 'descending'
          : undefined
        : 'ascending'
    studio.update(s => ({
      page: 0,
      row: undefined,
      query: { ...s.query, sort: direction ? { column, direction } : undefined },
    }))
  }

  // ── initial row → page ───────────────────────────────────────────────────────
  // When ?row= points to a row not on page 0, navigate to its page first.
  let didInitRow = false
  $effect(() => {
    if (didInitRow) return
    didInitRow = true
    const r = st.row
    if (r !== undefined && st.page === 0 && !query.search && !query.where && !query.sort && !previewOnly) {
      const targetPage = Math.floor(r / PAGE_SIZE)
      if (targetPage > 0) {
        studio.update({ page: targetPage })
      }
    }
  })

  // ── paging ───────────────────────────────────────────────────────────────────
  const pageCount = $derived(previewOnly ? 1 : Math.max(1, Math.ceil(total / PAGE_SIZE)))
  function goto(p: number): void {
    studio.update({ page: Math.min(Math.max(0, p), pageCount - 1), row: undefined })
  }

  /**
   * Page number input: validate before navigating.
   * Non-numeric or out-of-range: reset the input to the current page.
   */
  function onPageInput(e: Event): void {
    const inp = e.currentTarget as HTMLInputElement
    const raw = inp.value.trim()
    const n = parseInt(raw, 10)
    if (!Number.isFinite(n) || n < 1 || n > pageCount) {
      // Reject: reset visual value to current page
      inp.value = String(page + 1)
      inp.classList.add('ds-page-err')
      setTimeout(() => inp.classList.remove('ds-page-err'), 600)
      return
    }
    goto(n - 1)
  }

  // ── row detail ────────────────────────────────────────────────────────────────
  /**
   * The row for the detail panel.
   * First try the already-loaded page. If the row lives on a different page,
   * fall back to a targeted single-row fetch via client.row().
   */
  let detailRow = $state<ViewerRow | undefined>(undefined)
  let detailLoading = $state(false)

  $effect(() => {
    const rowIdx = st.row
    const t = target
    if (rowIdx === undefined || !t) {
      detailRow = undefined
      detailLoading = false
      return
    }

    // Check if the row is in the currently loaded page
    const inPage = rows.find(r => r.row_idx === rowIdx)
    if (inPage) {
      detailRow = inPage
      detailLoading = false
      return
    }

    // If the page is still loading, wait — don't issue a secondary fetch yet.
    // Once `loading` settles to false we re-run and either find it or fall through.
    if (loading) {
      detailLoading = false
      return
    }

    // Page has loaded and the row is genuinely not in it — fetch it individually.
    // This handles: (a) ?row= pointing to a different page, (b) filtered results
    // where the row doesn't appear in the current page at all.
    detailRow = undefined
    detailLoading = true
    const ac = new AbortController()
    ViewerClient.race(
      client.row(t.dataset, t.config, t.split, rowIdx),
      ac.signal,
    ).then(
      res => {
        if (!ac.signal.aborted) {
          detailRow = res.rows[0]
          // Update columns from the single-row response if we don't have them yet
          if (!columns.length && res.features.length) columns = res.features
          detailLoading = false
        }
      },
      e => {
        if (ac.signal.aborted || (e as Error)?.name === 'AbortError') return
        detailLoading = false
        onError?.(e)
      },
    )
    return () => ac.abort()
  })

  const detail = $derived.by(() => {
    if (st.row === undefined) return undefined
    const r = detailRow
    if (!r) return undefined
    return columns.map(c => [c.name, r.row[c.name]] as const)
  })

  function onRowDetail(rowIdx: number): void { studio.update({ row: rowIdx }) }
  function closeDetail(): void { studio.update({ row: undefined }) }

  // ── SQL lazy load ──────────────────────────────────────────────────────────────
  async function enterSql(): Promise<void> {
    studio.update(s => ({ mode: 'sql', sql: s.sql ?? DEFAULT_SQL }))
    if (!SqlConsoleComp) SqlConsoleComp = (await import('./SqlConsole.svelte')).default
  }

  // ── Parquet pending / failed tracking ─────────────────────────────────────────
  // These are exposed to the SQL area so users know when conversion is running/broken.
  let parquetPending = $state<ParquetPendingEntry[]>([])
  let parquetFailed = $state<ParquetFailedEntry[]>([])

  // Keep parquet status up-to-date whenever the target changes (or when in sql mode).
  // Use config-level parquet (no split param) so the SQL console can query across all splits.
  $effect(() => {
    const t = target
    if (!t) return
    client.parquet(t.dataset, t.config).then(
      p => {
        parquetPending = p.pending ?? []
        parquetFailed = p.failed ?? []
      },
      () => { /* ignore — SqlConsole will also attempt this and show any real error */ },
    )
  })

  // ── Keyboard navigation ────────────────────────────────────────────────────────
  function onKeydown(e: KeyboardEvent): void {
    // Ignore when focus is inside an interactive child (inputs, textareas, selects)
    const tag = (e.target as HTMLElement | null)?.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return

    if (e.key === 'Escape') {
      e.preventDefault()
      closeDetail()
      return
    }

    if (st.row !== undefined && st.mode === 'table') {
      // Arrow up/down: navigate between rows in detail panel
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        if (st.row > 0) onRowDetail(st.row - 1)
        return
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        onRowDetail(st.row + 1)
        return
      }
    }

    // Arrow left/right: previous/next page (only when no detail open, or in table mode)
    if (e.key === 'ArrowLeft') {
      e.preventDefault()
      if (page > 0) goto(page - 1)
      return
    }
    if (e.key === 'ArrowRight') {
      e.preventDefault()
      if (page < pageCount - 1) goto(page + 1)
      return
    }
  }
</script>

{#if metaError}
  <div class={`ds-root ${className}`} style={`height:${heightCss}`} role="region" aria-label={dataset}>
    <div class="ds-error" role="alert">{metaError}</div>
  </div>
{:else}
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div
    class={`ds-root ${className}`}
    style={`height:${heightCss}`}
    tabindex="0"
    aria-label={dataset}
    onkeydown={onKeydown}
    role="region"
  >
    <div class="ds-toolbar">
      <div class="ds-tabs" role="tablist">
        <button
          role="tab"
          aria-selected={st.mode === 'table'}
          aria-controls="ds-tabpanel-data"
          class={st.mode === 'table' ? 'on' : ''}
          onclick={() => studio.update({ mode: 'table' })}
        >{labels.tabData}</button>
        {#if canSql}
          <button
            role="tab"
            aria-selected={st.mode === 'sql'}
            aria-controls="ds-tabpanel-sql"
            class={st.mode === 'sql' ? 'on' : ''}
            onclick={() => void enterSql()}
          >{labels.tabSql}</button>
        {/if}
      </div>

      {#if configs.length > 1}
        <select
          aria-label={labels.subsetLabel}
          value={configSel}
          onchange={e => {
            colFilters = {}
            studio.update({ config: e.currentTarget.value, split: undefined, page: 0, row: undefined, query: { search: '', where: '' } })
          }}
        >
          {#each configs as c (c)}<option value={c}>{c}</option>{/each}
        </select>
      {/if}

      {#if splitNames.length > 1}
        <select
          aria-label={labels.splitLabel}
          value={splitSel}
          onchange={e => {
            colFilters = {}
            studio.update({ split: e.currentTarget.value, page: 0, row: undefined, query: { search: '', where: '' } })
          }}
        >
          {#each splitNames as s (s)}<option value={s}>{s}</option>{/each}
        </select>
      {/if}

      {#if st.mode === 'table' && canSearch}
        <input
          class="ds-input"
          type="search"
          placeholder={labels.searchPlaceholder}
          value={searchText}
          oninput={e => onSearchInput(e.currentTarget.value)}
          aria-label={labels.searchLabel}
        />
      {/if}

      {#if st.mode === 'table' && canFilter}
        <input
          class="ds-input ds-where"
          placeholder={labels.filterPlaceholder}
          value={whereText}
          oninput={e => { whereText = e.currentTarget.value }}
          onkeydown={e => { if (e.key === 'Enter') onWhereSubmit() }}
          aria-label={labels.filterLabel}
        />
      {/if}

      {#if source && st.mode === 'table'}
        <span class="ds-count">
          {format(labels.rowsCount, { n: total.toLocaleString() })}{partial ? ` ${labels.partialSuffix}` : ''}
        </span>
      {/if}
    </div>

    {#if st.mode === 'sql' && canSql && target}
      <div id="ds-tabpanel-sql" role="tabpanel" aria-label={labels.tabSql}>
      {#if parquetPending.length > 0}
        <div class="ds-note ds-parquet-pending" role="status">
          Parquet files are being processed… ({parquetPending.map(p => p.split).join(', ')})
        </div>
      {/if}
      {#if parquetFailed.length > 0}
        <div class="ds-error ds-parquet-failed" role="alert">
          {#each parquetFailed as f (f.split)}
            <div>Split <strong>{f.split}</strong>: Parquet conversion failed{f.error ? ` — ${f.error}` : '.'}</div>
          {/each}
        </div>
      {/if}
      {#if SqlConsoleComp}
        {@const C = SqlConsoleComp}
        <C
          {client}
          {target}
          columns={columnNames}
          sql={st.sql ?? DEFAULT_SQL}
          onSqlChange={sql => studio.update({ sql })}
          {onError}
          engine={sqlEngine}
          {labels}
          studioState={st}
        />
      {:else}
        <div class="ds-skeleton">{labels.sqlLoading}</div>
      {/if}
      </div>
    {:else}
      <div id="ds-tabpanel-data" role="tabpanel" aria-label={labels.tabData}>
      {#if feats.showInfo && target}
        <DatasetInfo
          {dataset}
          config={target.config}
          split={target.split}
          {client}
          {labels}
        />
      {/if}
      {#if feats.showLibraries && target}
        <CompatibleLibraries
          {dataset}
          config={target.config}
          {client}
          {labels}
        />
      {/if}
      {#if previewOnly && feats.previewNote}<div class="ds-note">{labels.previewNote}</div>{/if}
      {#if partial && feats.partialNote}<div class="ds-note">{labels.partialNote}</div>{/if}
      {#if error}<div class="ds-error" role="alert">{error}</div>{/if}

      <div class={`ds-table${loading ? ' ds-loading' : ''}`}>
        {#if loaded}
          <DataTable
            features={columns}
            {rows}
            sort={canSort ? query.sort : undefined}
            {onSort}
            {onRowDetail}
            {statByCol}
            colFilters={canFilter ? colFilters : {}}
            {onColumnFilter}
            {canSort}
            canFilter={canFilter}
            {labels}
            searchQuery={canSearch ? query.search : ''}
          />
        {:else if !error}
          <div class="ds-skeleton">{labels.loading}</div>
        {/if}
        {#if loaded && rows.length === 0 && !loading}
          <div class="ds-empty">{labels.empty}</div>
        {/if}
      </div>

      {#if !previewOnly}
        <div class="ds-pager">
          <button class="ds-btn" aria-label={labels.firstPage} onclick={() => goto(0)} disabled={page === 0}>«</button>
          <button class="ds-btn" onclick={() => goto(page - 1)} disabled={page === 0}>{labels.prevPageText}</button>
          <span>
            {labels.pageLabel}
            <input
              class="ds-page"
              type="number"
              min={1}
              max={pageCount}
              value={page + 1}
              aria-label={labels.pageLabel}
              onchange={onPageInput}
            />
            / {pageCount.toLocaleString()}
          </span>
          <button class="ds-btn" onclick={() => goto(page + 1)} disabled={page >= pageCount - 1}>{labels.nextPageText}</button>
          <button class="ds-btn" aria-label={labels.lastPage} onclick={() => goto(pageCount - 1)} disabled={page >= pageCount - 1}>»</button>
        </div>
      {/if}
      </div>
    {/if}

    {#if st.row !== undefined && st.mode === 'table'}
      {#if detailLoading}
        <aside class="ds-detail ds-detail-loading" aria-label={format(labels.rowTitle, { n: st.row })}>
          <header>
            <strong>{format(labels.rowTitle, { n: st.row.toLocaleString() })}</strong>
            <button class="ds-btn" onclick={closeDetail} aria-label={labels.close}>✕</button>
          </header>
          <div class="ds-skeleton">{labels.loading}</div>
        </aside>
      {:else if detail}
        <RowDetail rowNumber={st.row} values={detail} features={columns} onClose={closeDetail} {labels} />
      {/if}
    {/if}
  </div>
{/if}

<style>
  /* Page input error flash */
  :global(.ds-page-err) {
    outline: 2px solid var(--ds-err) !important;
    animation: ds-shake 0.3s ease;
  }
  @keyframes ds-shake {
    0%,100% { transform: translateX(0); }
    25% { transform: translateX(-3px); }
    75% { transform: translateX(3px); }
  }
  /* Detail loading state */
  .ds-detail-loading {
    position: absolute; top: 0; right: 0; bottom: 0;
    width: min(440px, 90%);
    background: var(--ds-bg);
    border-left: 1px solid var(--ds-border);
    box-shadow: -8px 0 24px rgba(0,0,0,.12);
    z-index: 5;
  }
  .ds-detail-loading header {
    display: flex; justify-content: space-between; align-items: center;
    padding: 8px 12px;
    border-bottom: 1px solid var(--ds-border);
  }
</style>
