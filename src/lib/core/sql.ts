import { DEFAULT_SQL } from './constants'
export { DEFAULT_SQL }
import { asyncRow, executeSql, streamRowBatches, type AsyncRow, type ScannableDataSource, type SqlPrimitive } from 'squirreling'
import { asyncBufferFromUrl, cachedAsyncBuffer, parquetMetadataAsync, parquetReadObjects, parquetSchema, type AsyncBuffer, type FileMetaData } from 'hyparquet'
import { compressors } from 'hyparquet-compressors'
import type { SqlEngine, SqlPrimitive as SqlValue, SqlResult } from './sqlEngine'
import type { ParquetFile } from './types'

export type { SqlResult }

/**
 * OPTIONAL lightweight SQL engine (squirreling + hyparquet), an alternative to the default DuckDB-WASM engine.
 * Separate module so it only loads when requested; pulls in squirreling (~13 KB gzip) + hyparquet.
 * Reads the HF backend Parquet export; streams row groups; reads only projected columns; HTTP Range.
 */

interface FileHandle {
  file: AsyncBuffer
  metadata: FileMetaData
}

async function openFile(url: string, signal?: AbortSignal): Promise<FileHandle> {
  signal?.throwIfAborted()
  const raw = await asyncBufferFromUrl({ url })
  const file = cachedAsyncBuffer(raw)
  const metadata = await parquetMetadataAsync(file)
  return { file, metadata }
}

/** Combine multiple Parquet shards into one `data` table */
export async function parquetSource(files: ParquetFile[], signal?: AbortSignal): Promise<ScannableDataSource> {
  const handles = await Promise.all(files.map(f => openFile(f.url, signal)))
  const first = handles[0]
  if (!first) throw new Error('no parquet files')
  const columns = parquetSchema(first.metadata).children.map(c => c.element.name)
  const numRows = handles.reduce((n, h) => n + Number(h.metadata.num_rows), 0)

  return {
    numRows,
    columns,
    scan({ columns: want, signal: scanSignal }) {
      const cols = want?.length ? want : columns
      async function* rows(): AsyncGenerator<AsyncRow> {
        for (const { file, metadata } of handles) {
          let start = 0
          for (const rg of metadata.row_groups) {
            scanSignal?.throwIfAborted()
            const end = start + Number(rg.num_rows)
            const objs = await parquetReadObjects({ file, metadata, columns: cols, rowStart: start, rowEnd: end, compressors })
            for (const o of objs) yield asyncRow(o as Record<string, SqlPrimitive>, cols)
            start = end
          }
        }
      }
      return { rows, appliedWhere: false, appliedLimitOffset: false }
    },
  }
}

export async function runSql(opts: {
  source: ScannableDataSource
  query: string
  maxRows?: number
  signal?: AbortSignal
}): Promise<SqlResult> {
  const { source, query, maxRows = 10_000, signal } = opts
  const t0 = performance.now()
  const results = executeSql({ tables: { data: source }, query, signal })
  const out: Record<string, SqlPrimitive>[] = []
  let truncated = false
  for await (const batch of streamRowBatches(results, { batchRows: 512 })) {
    for (const r of batch) {
      if (out.length >= maxRows) { truncated = true; break }
      out.push(r)
    }
    if (truncated) break // leaving the loop closes the upstream generator
  }
  return { columns: results.columns, rows: out as unknown as Record<string, SqlValue>[], truncated, ms: performance.now() - t0 }
}

/** Optional lightweight SQL engine. Default engine is DuckDB-WASM (`createDuckDbEngine`). */
export function squirrelingEngine(source: ScannableDataSource): SqlEngine {
  return {
    run: (query, opts = {}) => runSql({ source, query, signal: opts.signal, maxRows: opts.maxRows }),
  }
}
