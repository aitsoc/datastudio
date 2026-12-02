<script lang="ts">
  import CellView from './CellView.svelte'
  import FeatureTypeBadge from './FeatureTypeBadge.svelte'
  import Histogram from './Histogram.svelte'
  import { isSortable, TruncatedCell } from '../core/source'
  import type { ColumnFilter } from '../core/stats'
  import type { ColumnStatistics, Feature, Sort, ViewerRow } from '../core/types'
  import { DEFAULT_LABELS, type DataStudioLabels } from '../core/strings'

  let {
    features,
    rows,
    sort = undefined,
    onSort,
    onRowDetail,
    statByCol = new Map(),
    colFilters = {},
    onColumnFilter,
    canSort = true,
    canFilter = true,
    labels = DEFAULT_LABELS,
    /** Active search query text — passed to CellView for text highlighting */
    searchQuery = '',
  }: {
    features: Feature[]
    rows: ViewerRow[]
    sort?: Sort
    onSort: (column: string) => void
    onRowDetail: (rowIdx: number) => void
    statByCol?: Map<string, ColumnStatistics>
    colFilters?: Record<string, ColumnFilter>
    onColumnFilter: (column: string, f: ColumnFilter | undefined) => void
    canSort?: boolean
    canFilter?: boolean
    labels?: DataStudioLabels
    searchQuery?: string
  } = $props()

  function sortDir(col: string): Sort['direction'] | undefined {
    return sort?.column === col ? sort.direction : undefined
  }

  const maxRowNum = $derived(Math.max(1, ...rows.map(r => r.row_idx + 1)))

  /** Wrap truncated cell values in TruncatedCell so CellView can render the badge */
  function cellValue(row: ViewerRow, colName: string): unknown {
    const v = row.row[colName]
    if (row.truncated_cells.includes(colName)) {
      return new TruncatedCell(v, colName, row.row_idx)
    }
    return v
  }
</script>

<div class="ds-table-wrap">
  <table class="ds-table-el" role="grid" aria-rowcount={rows.length + 1} aria-label="Data table">
    <thead>
      <tr>
        <th class="ds-rownum" scope="col" style={`min-width:${String(maxRowNum).length + 1}ch`}>#</th>
        {#each features as f (f.name)}
          {@const dir = sortDir(f.name)}
          <th
            scope="col"
            class={dir ? 'sorted' : ''}
            aria-sort={dir === 'ascending' ? 'ascending' : dir === 'descending' ? 'descending' : 'none'}
          >
            <div class="ds-th">
              <div class="ds-th-top">
                <span class="ds-th-name" title={f.name}>{f.name}</span>
                {#if canSort && isSortable(f.type)}
                  <button
                    class="ds-sort"
                    aria-label={`Sort by ${f.name}`}
                    onclick={() => onSort(f.name)}
                  >
                    {dir === 'ascending' ? '▲' : dir === 'descending' ? '▼' : '↕'}
                  </button>
                {/if}
              </div>
              <div class="ds-th-type">
                <FeatureTypeBadge type={f.type} {labels} />
              </div>
              {#if statByCol.get(f.name)}
                <Histogram
                  stat={statByCol.get(f.name)!}
                  feature={f}
                  activeKey={canFilter ? colFilters[f.name]?.key : undefined}
                  onFilter={(flt) => { if (canFilter) onColumnFilter(f.name, flt) }}
                  {labels}
                />
              {/if}
            </div>
          </th>
        {/each}
      </tr>
    </thead>
    <tbody>
      {#each rows as r, i (r.row_idx + ':' + i)}
        <tr class="ds-row" aria-rowindex={r.row_idx + 2} ondblclick={() => onRowDetail(r.row_idx)}>
          <td class="ds-rownum">{r.row_idx.toLocaleString()}</td>
          {#each features as f (f.name)}
            <td class={`ds-cell kind-${f.name}`}>
              <CellView feature={f} value={cellValue(r, f.name)} {labels} {searchQuery} />
            </td>
          {/each}
        </tr>
      {/each}
    </tbody>
  </table>
</div>

<style>
  .ds-table-wrap { flex: 1; min-height: 0; overflow: auto; }
  table.ds-table-el { border-collapse: separate; border-spacing: 0; width: max-content; min-width: 100%; font-size: 13px; }
  th, td { border-bottom: 1px solid var(--ds-border); border-right: 1px solid var(--ds-border); padding: 4px 10px; text-align: left; vertical-align: top; }
  thead th { position: sticky; top: 0; z-index: 2; background: var(--ds-panel); border-bottom: 1px solid var(--ds-border); min-width: 140px; }
  td { max-width: 480px; overflow: hidden; text-overflow: ellipsis; }
  .ds-rownum { position: sticky; left: 0; z-index: 1; background: var(--ds-panel); color: var(--ds-muted); text-align: right; font-variant-numeric: tabular-nums; min-width: 44px; }
  thead .ds-rownum { z-index: 3; }
  .ds-sort { border: 0; background: transparent; color: var(--ds-muted); cursor: pointer; font: inherit; padding: 0 2px; }
  th.sorted .ds-sort { color: var(--ds-accent); }
  .ds-row:hover td { background: color-mix(in srgb, var(--ds-accent) 4%, var(--ds-bg)); }
  .ds-th-type { margin: 2px 0 1px; }
</style>
