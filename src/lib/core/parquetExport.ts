import type { SqlPrimitive } from './sqlEngine'

/** Serialize SQL results to Parquet (hyparquet-writer, lazy). Returns raw bytes. */
export async function toParquet(columns: string[], rows: Record<string, SqlPrimitive>[]): Promise<ArrayBuffer> {
  const { parquetWriteBuffer, schemaFromColumnData } = await import('hyparquet-writer')
  // transpose rows→columns; normalize `undefined`→null; hyparquet-writer infers per-column type
  const columnData = columns.map(name => ({ name, data: rows.map(r => r[name] ?? null) }))
  return parquetWriteBuffer({ columnData, schema: schemaFromColumnData({ columnData }) })
}

/** Trigger a browser Parquet download */
export async function downloadParquet(filename: string, columns: string[], rows: Record<string, SqlPrimitive>[]): Promise<void> {
  const bytes = await toParquet(columns, rows)
  const blob = new Blob([bytes], { type: 'application/vnd.apache.parquet' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename.endsWith('.parquet') ? filename : `${filename}.parquet`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
