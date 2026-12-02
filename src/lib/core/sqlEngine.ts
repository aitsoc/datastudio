import type { ViewerClient } from './client'
import type { Target } from './source'
import type { ParquetFile } from './types'

/** SQL value. `bigint` for 64-bit integers; `Date` for timestamps. */
export type SqlPrimitive = string | number | bigint | boolean | null | Date | SqlPrimitive[] | { [k: string]: SqlPrimitive }

export interface SqlResult {
  columns: string[]
  rows: Record<string, SqlPrimitive>[]
  /** truncated at `maxRows` */
  truncated: boolean
  /** wall time in ms */
  ms: number
}

/** Pluggable SQL engine: read-only SQL over a table named `data`. */
export interface SqlEngine {
  run(query: string, opts?: { signal?: AbortSignal; maxRows?: number }): Promise<SqlResult>
  /** Optional cleanup: release underlying connections or resources. */
  close?(): Promise<void>
}

/** Context passed to a `SqlEngineFactory`. Data source = Parquet files exported by the HF backend. */
export interface SqlEngineContext {
  client: ViewerClient
  target: Target
  /** shards returned by the backend `/parquet` endpoint */
  parquetFiles: ParquetFile[]
}

/** Engine factory; pass `SqlEngine | SqlEngineFactory`. */
export type SqlEngineFactory = (ctx: SqlEngineContext) => SqlEngine | Promise<SqlEngine>
