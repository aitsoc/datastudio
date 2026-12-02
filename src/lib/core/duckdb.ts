import type { SqlEngine, SqlPrimitive, SqlResult } from './sqlEngine'
import type { ParquetFile } from './types'

/**
 * Default SQL engine: DuckDB-WASM in the browser (matches the official Hugging Face SQL Console).
 * Reads the HF backend Parquet export into a table named `data`. Full DuckDB SQL.
 * `@duckdb/duckdb-wasm` is an optional peer dependency, loaded lazily.
 */

export interface DuckDbEngineOptions {
  /** WASM bundle source. Default: `selectBundle(getJsDelivrBundles())` (CDN). Or pass explicit URLs (e.g. Vite `?url` imports). */
  bundle?: DuckDbBundle | 'jsdelivr'
  /** suppress WASM logging; default `silent` */
  logger?: 'debug' | 'silent'
  /** register shards by URL (HTTP range, default) or fully downloaded buffer (CORS-safe) */
  registerParquet?: 'url' | 'buffer'
  /** table name; default `data` */
  tableName?: string
  /** result cap; default 10_000 */
  maxRows?: number
}

/** subset of `@duckdb/duckdb-wasm` `DuckDBBundle` */
export interface DuckDbBundle {
  mainModule: string
  mainWorker: string | null
  pthreadWorker?: string | null
}

type ArrowTable = { schema: { fields: { name: string }[] }; numRows: number; toArray(): Record<string, unknown>[] }

interface DuckDbAsyncDuckDB {
  instantiate(mainModule: string, pthreadWorker?: string | null): Promise<unknown>
  connect(): Promise<{ query(sql: string): Promise<ArrowTable>; close(): Promise<void> }>
  registerFileURL(name: string, url: string, proto: number, directIO: boolean): Promise<void>
  registerFileBuffer(name: string, buffer: Uint8Array): Promise<void>
  terminate(): Promise<void>
}

let dbPromise: Promise<DuckDbAsyncDuckDB> | undefined

/** Lazily create a singleton in-browser DuckDB instance. */
async function getDb(opts: DuckDbEngineOptions): Promise<DuckDbAsyncDuckDB> {
  if (dbPromise) return dbPromise
  dbPromise = (async () => {
    const duckdb = await import('@duckdb/duckdb-wasm')
    const logger = new duckdb.ConsoleLogger(opts.logger === 'debug' ? duckdb.LogLevel.DEBUG : duckdb.LogLevel.WARNING)
    const bundle: DuckDbBundle =
      opts.bundle && typeof opts.bundle === 'object' ? opts.bundle : await duckdb.selectBundle(duckdb.getJsDelivrBundles())
    if (!bundle.mainWorker) throw new Error('DuckDB-WASM worker URL is required')
    // blob worker to satisfy cross-origin worker restrictions when loading the worker from a CDN
    const worker = new Worker(URL.createObjectURL(new Blob([`importScripts("${bundle.mainWorker.replaceAll('"', '%22')}");`], { type: 'text/javascript' })))
    const db = new duckdb.AsyncDuckDB(logger, worker) as unknown as DuckDbAsyncDuckDB
    await db.instantiate(bundle.mainModule, bundle.pthreadWorker ?? null)
    return db
  })()
  try {
    return await dbPromise
  } catch (e) {
    dbPromise = undefined
    throw e
  }
}

function safeName(s: string): string {
  return s.replace(/[^A-Za-z0-9_.-]/g, '_')
}

/** Normalize DuckDB-WASM Arrow values to plain JS. `bigint` kept; `Date` kept; `Uint8Array`→array. */
function normalize(v: unknown): SqlPrimitive {
  if (v === null || v === undefined) return null
  if (typeof v === 'bigint' || typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') return v
  if (v instanceof Date) return v
  if (v instanceof Uint8Array) return Array.from(v)
  if (Array.isArray(v)) return v.map(normalize)
  if (typeof v === 'object') {
    const out: { [k: string]: SqlPrimitive } = {}
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) out[k] = normalize(val)
    return out
  }
  return String(v)
}

/** Create a DuckDB-WASM `SqlEngine` over the given HF Parquet shards.
 *
 * The underlying DuckDB WASM instance is a singleton (expensive to init), but each call
 * to `createDuckDbEngine` gets its own lightweight connection. This means `CREATE OR REPLACE
 * VIEW data` is scoped per-connection — two DataStudio components on the same page no longer
 * overwrite each other's view.
 *
 * Call `engine.close()` when done to release the connection.
 */
export async function createDuckDbEngine(parquetFiles: ParquetFile[], opts: DuckDbEngineOptions = {}): Promise<SqlEngine & { close(): Promise<void> }> {
  const duckdb = await import('@duckdb/duckdb-wasm')
  const db = await getDb(opts)
  const table = opts.tableName ?? 'data'
  const maxRows = opts.maxRows ?? 10_000
  // Each call gets its own connection — isolated VIEW namespace per engine instance.
  const conn = await db.connect()

  // register every shard, then expose one `data` table
  const names: string[] = []
  for (let i = 0; i < parquetFiles.length; i++) {
    const f = parquetFiles[i]!
    const name = safeName(`shard_${i}_${f.filename || `part-${i}`}`)
    if (opts.registerParquet === 'buffer') {
      await registerBuffer(db, name, f.url)
    } else {
      try {
        await db.registerFileURL(name, f.url, duckdb.DuckDBDataProtocol.HTTP, false)
      } catch {
        await registerBuffer(db, name, f.url) // fall back to full download
      }
    }
    names.push(name)
  }
  if (!names.length) throw new Error('no parquet files')

  const list = names.map(n => `'${n.replaceAll("'", "''")}'`).join(', ')
  await conn.query(`CREATE OR REPLACE VIEW ${table} AS SELECT * FROM read_parquet([${list}], union_by_name=true)`)

  return {
    async run(query: string, runOpts: { signal?: AbortSignal; maxRows?: number } = {}): Promise<SqlResult> {
      runOpts.signal?.throwIfAborted()
      const cap = runOpts.maxRows ?? maxRows
      const t0 = performance.now()
      const result = await conn.query(query)
      const columns = result.schema.fields.map(f => f.name)
      let all = result.toArray()
      let truncated = false
      if (all.length > cap) { all = all.slice(0, cap); truncated = true }
      const rows: Record<string, SqlPrimitive>[] = all.map(r => {
        const o: Record<string, SqlPrimitive> = {}
        for (const c of columns) o[c] = normalize((r as Record<string, unknown>)[c])
        return o
      })
      return { columns, rows, truncated, ms: performance.now() - t0 }
    },
    async close(): Promise<void> {
      await conn.close()
    },
  }
}

async function registerBuffer(db: DuckDbAsyncDuckDB, name: string, url: string): Promise<void> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`fetch parquet failed: ${res.status}`)
  await db.registerFileBuffer(name, new Uint8Array(await res.arrayBuffer()))
}
