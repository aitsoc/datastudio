<script lang="ts">
  import type { ViewerClient } from '../core/client'
  import { quoteIdent } from '../core/client'
  import type { Target } from '../core/source'
  import type { SqlEngine, SqlEngineFactory, SqlPrimitive, SqlResult } from '../core/sqlEngine'
  import { createDuckDbEngine } from '../core/duckdb'
  import { DEFAULT_SQL } from '../core/constants'
  import { downloadCsv, toCsv } from '../core/csv'
  import { downloadParquet } from '../core/parquetExport'
  import { cellToString } from '../core/cells'
  import { DEFAULT_LABELS, format, type DataStudioLabels } from '../core/strings'
  import { writeUrl } from '../core/state'
  import type { StudioState } from '../core/types'
  import { onDestroy } from 'svelte'

  export type SqlEngineProp = SqlEngine | SqlEngineFactory

  let {
    client,
    target,
    columns = [],
    sql = $bindable(DEFAULT_SQL),
    onSqlChange,
    onError,
    engine,
    labels = DEFAULT_LABELS,
    /** Current studio state, used to generate shareable link with ?sql= */
    studioState = undefined,
  }: {
    client: ViewerClient
    target: Target
    columns?: string[]
    sql?: string
    onSqlChange?: (s: string) => void
    onError?: (e: unknown) => void
    engine?: SqlEngineProp
    labels?: DataStudioLabels
    studioState?: StudioState
  } = $props()

  let result = $state<SqlResult | undefined>(undefined)
  let sortCol = $state<string | undefined>(undefined)
  let sortDir = $state<'asc' | 'desc'>('asc')
  let error = $state<string | undefined>(undefined)
  let running = $state(false)
  let copyDone = $state(false)

  let engineCache = $state<{ key: string; p: Promise<SqlEngine> } | undefined>(undefined)
  let abort: AbortController | undefined = undefined
  const key = $derived(`${target.dataset}|${target.config}|${target.split}`)

  onDestroy(() => {
    if (engineCache) {
      engineCache.p.then(eng => {
        if ('close' in eng && typeof eng.close === 'function') {
          void (eng as { close(): Promise<void> }).close()
        }
      }).catch(() => {})
    }
  })

  function setSql(s: string): void {
    sql = s
    onSqlChange?.(s)
  }

  function getEngine(): Promise<SqlEngine> {
    if (engineCache?.key !== key) {
      const p = (async (): Promise<SqlEngine> => {
        // Use config-level parquet (no split param) so DuckDB can union all splits via union_by_name.
        // This matches the official HF SQL Console which queries across all splits of a config.
        const parquet = await client.parquet(target.dataset, target.config)
        if (typeof engine === 'function') return engine({ client, target, parquetFiles: parquet.parquet_files })
        if (engine) return engine
        return createDuckDbEngine(parquet.parquet_files)
      })()
      p.catch(() => { if (engineCache?.p === p) engineCache = undefined })
      engineCache = { key, p }
    }
    return engineCache.p
  }

  async function run(): Promise<void> {
    abort?.abort()
    const ac = new AbortController()
    abort = ac
    running = true
    error = undefined
    try {
      const eng = await getEngine()
      const r = await eng.run(sql, { signal: ac.signal })
      if (!ac.signal.aborted) { result = r; sortCol = undefined; sortDir = 'asc' }
    } catch (e) {
      if (ac.signal.aborted) return
      error = e instanceof Error ? e.message : String(e)
      onError?.(e)
    } finally {
      if (abort === ac) running = false
    }
  }

  function downloadCsvResult(): void {
    if (!result) return
    downloadCsv(`${target.dataset.replaceAll('/', '_')}-${target.split}`, toCsv(result.columns, result.rows))
  }

  async function downloadParquetResult(): Promise<void> {
    if (!result) return
    await downloadParquet(`${target.dataset.replaceAll('/', '_')}-${target.split}`, result.columns, result.rows)
  }

  function toggleSort(col: string): void {
    if (sortCol === col) sortDir = sortDir === 'asc' ? 'desc' : 'asc'
    else { sortCol = col; sortDir = 'asc' }
  }

  async function copyLink(): Promise<void> {
    // Build a shareable URL with the current SQL embedded as ?sql=
    const state: StudioState = studioState
      ? { ...studioState, mode: 'sql', sql }
      : { page: 0, query: { search: '', where: '' }, mode: 'sql', sql,
          config: target.config, split: target.split }
    const qs = writeUrl(state)
    const url = typeof location !== 'undefined'
      ? `${location.origin}${location.pathname}${qs ? `?${qs}` : ''}`
      : `?${qs}`
    try {
      await navigator.clipboard.writeText(url)
      copyDone = true
      setTimeout(() => { copyDone = false }, 2000)
    } catch {
      // Fallback: select a temporary input
      const inp = document.createElement('input')
      inp.value = url
      document.body.appendChild(inp)
      inp.select()
      document.execCommand('copy')
      inp.remove()
      copyDone = true
      setTimeout(() => { copyDone = false }, 2000)
    }
  }

  /**
   * Tab key in textarea: insert two spaces (like the official HF SQL editor).
   * Shift+Tab removes leading spaces.
   */
  function onTextareaKeydown(e: KeyboardEvent): void {
    const ta = e.currentTarget as HTMLTextAreaElement
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault()
      void run()
      return
    }
    if (e.key === 'Tab') {
      e.preventDefault()
      const start = ta.selectionStart
      const end = ta.selectionEnd
      const val = ta.value
      if (e.shiftKey) {
        // Remove up to 2 leading spaces from each selected line
        const lineStart = val.lastIndexOf('\n', start - 1) + 1
        const before = val.slice(0, lineStart)
        const selected = val.slice(lineStart, end)
        const dedented = selected.replace(/^  ?/gm, '')
        const removed = selected.length - dedented.length
        ta.value = before + dedented + val.slice(end)
        ta.selectionStart = Math.max(lineStart, start - Math.min(2, start - lineStart))
        ta.selectionEnd = end - removed
      } else {
        // Insert 2 spaces at cursor (or indent each selected line)
        if (start === end) {
          ta.value = val.slice(0, start) + '  ' + val.slice(end)
          ta.selectionStart = ta.selectionEnd = start + 2
        } else {
          const lineStart = val.lastIndexOf('\n', start - 1) + 1
          const before = val.slice(0, lineStart)
          const selected = val.slice(lineStart, end)
          const indented = selected.replace(/^/gm, '  ')
          ta.value = before + indented + val.slice(end)
          ta.selectionStart = start + 2
          ta.selectionEnd = end + (indented.length - selected.length)
        }
      }
      // Trigger Svelte reactivity
      setSql(ta.value)
    }
  }

  const sortedRows = $derived.by(() => {
    if (!result || !sortCol) return result?.rows ?? []
    const col = sortCol
    const dir = sortDir === 'asc' ? 1 : -1
    return [...result.rows].sort((a, b) => {
      const av = a[col], bv = b[col]
      if (av === bv) return 0
      if (av === null || av === undefined) return 1
      if (bv === null || bv === undefined) return -1
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir
      if (typeof av === 'bigint' && typeof bv === 'bigint') return (av < bv ? -1 : 1) * dir
      return String(av).localeCompare(String(bv)) * dir
    })
  })

  const examples = $derived.by(() => {
    const c = columns[0]
    const out: [string, string][] = [
      [labels.sqlPreview, DEFAULT_SQL],
      [labels.sqlCount, 'SELECT COUNT(*) AS n FROM data'],
    ]
    if (c) out.push([labels.sqlTopValues, `SELECT ${quoteIdent(c)}, COUNT(*) AS n FROM data GROUP BY ${quoteIdent(c)} ORDER BY n DESC LIMIT 20`])
    return out
  })

  function cell(v: SqlPrimitive | undefined): string {
    return cellToString(v)
  }
</script>

<div class="ds-sql">
  <div class="ds-sql-editor">
    <textarea
      value={sql}
      spellcheck={false}
      aria-label={labels.sqlAriaLabel}
      oninput={e => setSql(e.currentTarget.value)}
      onkeydown={onTextareaKeydown}
    ></textarea>
    <div class="ds-sql-bar">
      <button class="ds-btn ds-btn-primary" onclick={() => void run()} disabled={running}>
        {running ? labels.sqlRunning : labels.sqlRunShortcut}
      </button>
      {#each examples as [label, q] (label)}
        <button class="ds-btn" onclick={() => setSql(q)}>{label}</button>
      {/each}
      {#if result}
        <button class="ds-btn" onclick={downloadCsvResult}>{labels.sqlDownloadCsv}</button>
        <button class="ds-btn" onclick={() => void downloadParquetResult()}>{labels.sqlDownloadParquet}</button>
      {/if}
      <button class="ds-btn ds-btn-link" onclick={() => void copyLink()} title={labels.sqlCopyLink}>
        {copyDone ? '✓' : '🔗'} {labels.sqlCopyLink}
      </button>
      <span class="ds-sql-hint">{labels.sqlTableHint}</span>
    </div>
  </div>
  {#if error}<div class="ds-error" role="alert">{error}</div>{/if}
  {#if result}
    <div class="ds-sql-meta">
      {format(labels.sqlResultMeta, { rows: result.rows.length.toLocaleString(), ms: Math.round(result.ms) })}
      {result.truncated ? ` ${labels.sqlTruncated}` : ''}
    </div>
  {/if}
  <div class="ds-sql-result">
    {#if result}
      <div class="ds-table-wrap">
        <table class="ds-table-el">
          <thead>
            <tr>
              {#each result.columns as c (c)}
                <!--
                  aria-sort lives on <th>, not on the inner button.
                  The button is only the click target.
                -->
                <th
                  scope="col"
                  aria-sort={sortCol === c ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
                >
                  <button class="ds-sort" onclick={() => toggleSort(c)}>
                    {c}{sortCol === c ? (sortDir === 'asc' ? ' ▲' : ' ▼') : ''}
                  </button>
                </th>
              {/each}
            </tr>
          </thead>
          <tbody>
            {#each sortedRows as row, i (i)}
              <tr>
                {#each result.columns as c (c)}
                  <td title={cell(row[c])}>{cell(row[c])}</td>
                {/each}
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  </div>
</div>

<style>
  .ds-sql { display: flex; flex-direction: column; flex: 1; min-height: 0; }
  .ds-sql-editor { padding: 8px; display: flex; flex-direction: column; gap: 6px; }
  .ds-sql-editor textarea {
    width: 100%; min-height: 90px; resize: vertical; box-sizing: border-box;
    background: var(--ds-panel); color: var(--ds-fg);
    border: 1px solid var(--ds-border); border-radius: 6px;
    padding: 8px;
    font: 13px/1.5 ui-monospace, monospace;
    tab-size: 2;
  }
  .ds-sql-bar { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
  .ds-sql-hint { margin-left: auto; color: var(--ds-muted); }
  .ds-sql-meta { padding: 0 10px 6px; color: var(--ds-muted); }
  .ds-sql-result { flex: 1; min-height: 0; display: flex; }
  .ds-table-wrap { flex: 1; overflow: auto; }
  table.ds-table-el { border-collapse: collapse; font-size: 13px; }
  th, td { border: 1px solid var(--ds-border); padding: 4px 10px; text-align: left; }
  thead th { position: sticky; top: 0; background: var(--ds-panel); }
  .ds-sort {
    border: 0; background: transparent; color: var(--ds-fg);
    cursor: pointer; font: inherit; padding: 0;
    white-space: nowrap;
  }
  .ds-sort:hover { color: var(--ds-accent); }
  .ds-btn-link { font-size: 12px; }
  .ds-btn-link:global(.done) { color: var(--ds-accent); }
</style>
