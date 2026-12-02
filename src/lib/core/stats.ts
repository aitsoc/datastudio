import { quoteIdent, quoteString } from './client'
import type { ColumnStatistics, Feature } from './types'

/** Filter produced by clicking a histogram bar: `where` is a `/filter` clause, `key` marks the active bar */
export interface ColumnFilter {
  where: string
  key: string
}

export interface Bar {
  label: string
  count: number
  filter?: ColumnFilter
}

/** Format an ISO-8601 date string to a compact display label */
function formatDateEdge(iso: string): string {
  // Try to parse and display as a locale date; fall back to the raw string
  try {
    const d = new Date(iso)
    if (!Number.isNaN(d.getTime())) {
      // If the string looks like a date-only value keep it compact
      return iso.length <= 10 ? iso : d.toISOString().slice(0, 10)
    }
  } catch {
    // ignore
  }
  return iso
}

/** Format a numeric edge for display */
function formatNumericEdge(n: number | undefined): string {
  if (n === undefined) return ''
  return Number.isInteger(n) ? String(n) : n.toPrecision(4)
}

/**
 * Convert column statistics to bar chart data.
 * Returns `undefined` when there is nothing renderable (not even a nan bar).
 * Returns `{ bars: [], nan }` when only the nan proportion is available (media/text columns).
 */
export function toBars(stat: ColumnStatistics, feature: Feature | undefined): { bars: Bar[]; nan: number } | undefined {
  const s = stat.column_statistics ?? {}
  const col = stat.column_name
  const colType = stat.column_type
  const nan = Number(s.nan_proportion ?? 0)

  // ── datetime ──────────────────────────────────────────────────────────────
  // bin_edges are ISO-8601 strings; display only, no click filter
  if (colType === 'datetime') {
    const hist = s.histogram as { hist?: number[]; bin_edges?: string[] } | undefined
    if (hist?.hist && hist.bin_edges) {
      const { hist: counts, bin_edges: edges } = hist
      return {
        nan,
        bars: counts.map((count, i) => ({
          label: `${formatDateEdge(edges[i] ?? '')} – ${formatDateEdge(edges[i + 1] ?? '')}`,
          count,
          // no filter: datetime range filtering requires quoting ISO strings which is non-trivial
        })),
      }
    }
    // No histogram but we still have nan
    return { bars: [], nan }
  }

  // ── string_text ───────────────────────────────────────────────────────────
  // No histogram or frequencies — only nan proportion (and optional char-count stats)
  if (colType === 'string_text') {
    return { bars: [], nan }
  }

  // ── media: audio / image / video ──────────────────────────────────────────
  // Only nan_proportion is available; show just the nan bar
  if (colType === 'audio' || colType === 'image' || colType === 'video') {
    return { bars: [], nan }
  }

  // ── numeric: float / int ──────────────────────────────────────────────────
  // bin_edges are numbers; int columns get integer labels
  if (colType === 'float' || colType === 'int') {
    const hist = s.histogram as { hist?: number[]; bin_edges?: number[] } | undefined
    if (hist?.hist && hist.bin_edges) {
      const { hist: counts, bin_edges: edges } = hist
      return {
        nan,
        bars: counts.map((count, i) => {
          const lo = edges[i]
          const hi = edges[i + 1]
          const last = i === counts.length - 1
          return {
            label: `${formatNumericEdge(lo)} – ${formatNumericEdge(hi)}`,
            count,
            filter:
              lo !== undefined && hi !== undefined
                ? {
                    key: `${col}:${i}`,
                    where: `${quoteIdent(col)}>=${lo} AND ${quoteIdent(col)}${last ? '<=' : '<'}${hi}`,
                  }
                : undefined,
          }
        }),
      }
    }
    return { bars: [], nan }
  }

  // ── list ──────────────────────────────────────────────────────────────────
  // Shows the length distribution histogram when present; no click filter (length filtering not supported by /filter)
  if (colType === 'list') {
    const hist = s.histogram as { hist?: number[]; bin_edges?: number[] } | undefined
    if (hist?.hist && hist.bin_edges) {
      const { hist: counts, bin_edges: edges } = hist
      return {
        nan,
        bars: counts.map((count, i) => ({
          label: `${formatNumericEdge(edges[i])} – ${formatNumericEdge(edges[i + 1])}`,
          count,
          // no filter: list-length range filtering is not supported by /filter
        })),
      }
    }
    return { bars: [], nan }
  }

  // ── frequencies: class_label / bool / string_label ────────────────────────
  const freq = s.frequencies as Record<string, number> | undefined
  if (freq) {
    const names = (feature?.type as { names?: string[] } | undefined)?.names
    const entries = Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 12) // top-N same as official
    return {
      nan,
      bars: entries.map(([name, count]) => {
        let where: string | undefined
        if (colType === 'class_label' && names) {
          const idx = names.indexOf(name)
          if (idx >= 0) where = `${quoteIdent(col)}=${idx}`
        } else if (colType === 'bool') {
          where = `${quoteIdent(col)}=${name === 'True' || name === 'true' ? 'true' : 'false'}`
        } else if (colType === 'string_label') {
          where = `${quoteIdent(col)}=${quoteString(name)}`
        }
        return { label: name, count, filter: where ? { key: `${col}:${name}`, where } : undefined }
      }),
    }
  }

  // ── generic numeric histogram fallback ────────────────────────────────────
  // Handles any other numeric column_type that sends a histogram
  const hist = s.histogram as { hist?: number[]; bin_edges?: number[] } | undefined
  if (hist?.hist && hist.bin_edges) {
    const { hist: counts, bin_edges: edges } = hist
    return {
      nan,
      bars: counts.map((count, i) => {
        const lo = edges[i]
        const hi = edges[i + 1]
        const last = i === counts.length - 1
        return {
          label: `${formatNumericEdge(lo)} – ${formatNumericEdge(hi)}`,
          count,
          filter:
            lo !== undefined && hi !== undefined
              ? {
                  key: `${col}:${i}`,
                  where: `${quoteIdent(col)}>=${lo} AND ${quoteIdent(col)}${last ? '<=' : '<'}${hi}`,
                }
              : undefined,
        }
      }),
    }
  }

  return undefined
}
