<script lang="ts">
  import type { ViewerClient } from '../core/client'
  import { DEFAULT_LABELS, type DataStudioLabels } from '../core/strings'
  import type { SizeResponse } from '../core/types'

  let {
    dataset,
    config,
    split,
    client,
    labels = DEFAULT_LABELS,
  }: {
    dataset: string
    config: string
    split: string
    client: ViewerClient
    labels?: DataStudioLabels
  } = $props()

  // ── state ─────────────────────────────────────────────────────────────────────
  let size = $state<SizeResponse | undefined>(undefined)
  let loading = $state(false)
  let expanded = $state(false)

  // ── fetch on first render (SSR-safe: guard with typeof window) ─────────────────
  // Using $effect instead of onMount so it re-runs if props change.
  $effect(() => {
    // SSR guard — do nothing on the server
    if (typeof window === 'undefined') return

    const c = client
    const d = dataset
    const cfg = config
    const sp = split

    loading = true
    size = undefined

    let live = true
    // /size with config+split gives per-split details; /size with just dataset gives totals.
    // We fetch once with all params to get the per-split row in one round-trip.
    c.size(d, cfg, sp).catch(() => c.size(d)).then(
      s => { if (live) { size = s ?? undefined; loading = false } },
      () => { if (live) loading = false },
    )
    return () => { live = false }
  })

  // ── helpers ───────────────────────────────────────────────────────────────────
  function humanBytes(n: number | undefined | null): string {
    if (n == null) return '—'
    if (n >= 1_073_741_824) return `${(n / 1_073_741_824).toFixed(2)} GB`
    if (n >= 1_048_576) return `${(n / 1_048_576).toFixed(2)} MB`
    if (n >= 1_024) return `${(n / 1_024).toFixed(1)} KB`
    return `${n} B`
  }

  function humanRows(n: number | undefined | null): string {
    if (n == null) return '—'
    return n.toLocaleString()
  }

  // ── derived stats ─────────────────────────────────────────────────────────────
  const datasetEntry = $derived(size?.size?.dataset)
  const configEntry = $derived(size?.size?.configs?.find(c => c.config === config))
  const splitEntry = $derived(size?.size?.splits?.find(s => s.config === config && s.split === split))
  const isPartial = $derived(size?.partial ?? false)
  const hasData = $derived(!loading && (!!datasetEntry || !!configEntry || !!splitEntry))
</script>

{#if hasData}
  <div class="ds-info-bar">
    <button
      class="ds-info-toggle"
      aria-expanded={expanded}
      aria-controls="ds-info-panel"
      onclick={() => { expanded = !expanded }}
    >
      <span class="ds-info-label">{labels.infoTitle}</span>
      {#if isPartial}
        <span class="ds-info-partial">partial</span>
      {/if}
      {#if splitEntry}
        <span class="ds-info-stat">
          <span class="ds-info-key">{split}:</span>
          {humanRows(splitEntry.num_rows)} rows
          · {splitEntry.num_columns} cols
          · {humanBytes(splitEntry.num_bytes_parquet_files)}
        </span>
      {:else if datasetEntry}
        <span class="ds-info-stat">
          {humanRows(datasetEntry.num_rows)} rows
          · {humanBytes(datasetEntry.num_bytes_parquet_files)}
        </span>
      {/if}
      <span class="ds-info-chevron" aria-hidden="true">{expanded ? '▴' : '▾'}</span>
    </button>

    {#if expanded}
      <div id="ds-info-panel" class="ds-info-panel" role="region" aria-label={labels.infoTitle}>
        {#if splitEntry}
          <div class="ds-info-section">
            <strong>Split: {split}</strong>
            <dl class="ds-info-dl">
              <dt>Rows</dt><dd>{humanRows(splitEntry.num_rows)}</dd>
              <dt>Columns</dt><dd>{splitEntry.num_columns}</dd>
              <dt>Parquet</dt><dd>{humanBytes(splitEntry.num_bytes_parquet_files)}</dd>
              {#if splitEntry.num_bytes_original_files != null}
                <dt>Original</dt><dd>{humanBytes(splitEntry.num_bytes_original_files)}</dd>
              {/if}
            </dl>
          </div>
        {/if}

        {#if configEntry}
          <div class="ds-info-section">
            <strong>Config: {config}</strong>
            <dl class="ds-info-dl">
              <dt>Rows</dt><dd>{humanRows(configEntry.num_rows)}</dd>
              <dt>Columns</dt><dd>{configEntry.num_columns}</dd>
              <dt>Parquet</dt><dd>{humanBytes(configEntry.num_bytes_parquet_files)}</dd>
            </dl>
          </div>
        {/if}

        {#if datasetEntry}
          <div class="ds-info-section">
            <strong>Dataset: {dataset}</strong>
            <dl class="ds-info-dl">
              <dt>Rows</dt><dd>{humanRows(datasetEntry.num_rows)}</dd>
              <dt>Parquet</dt><dd>{humanBytes(datasetEntry.num_bytes_parquet_files)}</dd>
              {#if datasetEntry.num_bytes_original_files != null}
                <dt>Original</dt><dd>{humanBytes(datasetEntry.num_bytes_original_files)}</dd>
              {/if}
            </dl>
          </div>
        {/if}
      </div>
    {/if}
  </div>
{/if}

<style>
  .ds-info-bar {
    border-bottom: 1px solid var(--ds-border);
    background: var(--ds-panel);
    font-size: 12px;
    flex-shrink: 0;
  }
  .ds-info-toggle {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    padding: 4px 10px;
    border: 0;
    background: transparent;
    color: var(--ds-muted);
    cursor: pointer;
    font: inherit;
    text-align: left;
    white-space: nowrap;
    overflow: hidden;
  }
  .ds-info-toggle:hover { color: var(--ds-fg); }
  .ds-info-label { font-weight: 600; color: var(--ds-fg); flex-shrink: 0; }
  .ds-info-partial {
    background: color-mix(in srgb, var(--ds-accent) 20%, transparent);
    color: var(--ds-accent);
    border-radius: 10px;
    padding: 1px 7px;
    font-size: 10px;
    flex-shrink: 0;
  }
  .ds-info-stat {
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--ds-muted);
  }
  .ds-info-key { font-weight: 600; color: var(--ds-fg); }
  .ds-info-chevron { margin-left: auto; font-size: 10px; flex-shrink: 0; }

  .ds-info-panel {
    display: flex;
    flex-wrap: wrap;
    gap: 0;
    border-top: 1px solid var(--ds-border);
    padding: 8px 10px;
    background: var(--ds-bg);
  }
  .ds-info-section {
    flex: 1 1 160px;
    min-width: 0;
    padding: 0 16px 0 0;
    border-right: 1px solid var(--ds-border);
    margin-right: 16px;
  }
  .ds-info-section:last-child {
    border-right: 0;
    margin-right: 0;
  }
  .ds-info-section strong { font-size: 11px; color: var(--ds-fg); display: block; margin-bottom: 4px; }
  .ds-info-dl {
    margin: 0;
    display: grid;
    grid-template-columns: auto 1fr;
    column-gap: 8px;
    row-gap: 1px;
  }
  .ds-info-dl dt { color: var(--ds-muted); }
  .ds-info-dl dd { margin: 0; font-variant-numeric: tabular-nums; }
</style>
