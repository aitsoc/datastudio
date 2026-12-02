<script lang="ts">
  import { toBars, type ColumnFilter } from '../core/stats'
  import { DEFAULT_LABELS, format, type DataStudioLabels } from '../core/strings'
  import type { ColumnStatistics, Feature } from '../core/types'

  let {
    stat,
    feature,
    activeKey,
    onFilter,
    labels = DEFAULT_LABELS,
  }: {
    stat: ColumnStatistics
    feature?: Feature
    activeKey?: string
    onFilter: (f: ColumnFilter | undefined) => void
    labels?: DataStudioLabels
  } = $props()

  const data = $derived(toBars(stat, feature))
  const hasBars = $derived(!!data && data.bars.length > 0)
  // Use reduce instead of spread to avoid stack overflow on very large bar counts
  const max = $derived(hasBars ? data!.bars.reduce((m, b) => b.count > m ? b.count : m, 1) : 1)
  const W = 100
  const H = 28
  // Guard: only divide when there are bars to avoid NaN/Infinity
  const bw = $derived(hasBars ? W / data!.bars.length : 0)

  function clickBar(e: MouseEvent, filter: ColumnFilter | undefined, active: boolean | undefined): void {
    e.stopPropagation()
    if (filter) onFilter(active ? undefined : filter)
  }
</script>

{#if !data}
  <!-- No statistics for this column; show nothing (not even an empty bar) -->
{:else if !hasBars}
  <!-- Only nan bar or media column: render a minimal placeholder with the nan strip -->
  <div class="ds-hist ds-hist-empty" aria-hidden="true">
    {#if data.nan > 0}
      <div
        class="ds-nan"
        title={format(labels.missingTitle, { pct: (data.nan * 100).toFixed(1) })}
        style={`width:${Math.min(100, data.nan * 100)}%`}
      ></div>
    {/if}
  </div>
{:else}
  <div class="ds-hist" role="img" aria-label={`${stat.column_name} distribution`}>
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
      {#each data.bars as b, i (i)}
        {@const h = Math.max(1, (b.count / max) * H)}
        {@const active = b.filter && b.filter.key === activeKey}
        <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
        <rect
          x={i * bw + 0.3}
          width={Math.max(0.5, bw - 0.6)}
          y={H - h}
          height={h}
          class={[
            'ds-bar',
            b.filter ? 'ds-bar-click' : '',
            active ? 'ds-bar-active' : '',
          ].filter(Boolean).join(' ')}
          role={b.filter ? 'button' : undefined}
          aria-label={b.filter ? `Filter: ${b.label} (${b.count})` : undefined}
          aria-pressed={active ? 'true' : b.filter ? 'false' : undefined}
          tabindex={b.filter ? 0 : undefined}
          onclick={b.filter ? (e: MouseEvent) => clickBar(e, b.filter, active) : undefined}
          onmousedown={b.filter ? (e: MouseEvent) => e.stopPropagation() : undefined}
          onkeydown={b.filter
            ? (e: KeyboardEvent) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  onFilter(active ? undefined : b.filter)
                }
              }
            : undefined}
        >
          <title>{`${b.label}: ${b.count.toLocaleString()}`}</title>
        </rect>
      {/each}
    </svg>
    {#if data.nan > 0}
      <div
        class="ds-nan"
        title={format(labels.missingTitle, { pct: (data.nan * 100).toFixed(1) })}
        style={`width:${Math.min(100, data.nan * 100)}%`}
        aria-label={format(labels.missingTitle, { pct: (data.nan * 100).toFixed(1) })}
      ></div>
    {/if}
  </div>
{/if}
