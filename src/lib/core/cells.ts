import { TruncatedCell } from './source'

/** Reduce a feature type to a render kind */
export type CellKind =
  | 'text'
  | 'number'
  | 'bool'
  | 'label'
  | 'image'
  | 'audio'
  | 'video'
  | 'nested'
  | 'binary'
  | 'array'
  | 'translation'
  | 'json'
  | 'pdf'
  | 'mesh'

export function cellKind(type: unknown): CellKind {
  if (!type || typeof type !== 'object') return 'text'
  if (Array.isArray(type)) return 'nested'
  const t = type as { _type?: string; dtype?: string }
  switch (t._type) {
    case 'ClassLabel': return 'label'
    case 'Image': return 'image'
    case 'Audio': return 'audio'
    case 'Video': return 'video'
    case 'Pdf': return 'pdf'
    case 'Mesh': return 'mesh'
    case 'Array2D':
    case 'Array3D':
    case 'Array4D':
    case 'Array5D':
      return 'array'
    case 'Translation':
    case 'TranslationVariableLanguages':
      return 'translation'
    case 'Value': {
      const d = String(t.dtype)
      if (d === 'bool') return 'bool'
      if (d === 'binary' || d === 'large_binary') return 'binary'
      if (d === 'json' || d === 'large_string_json') return 'json'
      if (/^(u?int|float|double|decimal)/.test(d)) return 'number'
      return 'text'
    }
    case 'Sequence':
    case 'List':
    case 'LargeList':
      return 'nested'
    default:
      return 'nested'
  }
}

export function compactJson(v: unknown, max = 200): string {
  let s: string
  try {
    s = JSON.stringify(v, (_k, x) => (typeof x === 'bigint' ? x.toString() : x)) ?? String(v)
  } catch {
    s = String(v)
  }
  return s.length > max ? s.slice(0, max) + '…' : s
}

/** Plain-text rendering (for titles/copy); `null`/`undefined` → empty */
export function cellToString(v: unknown): string {
  if (v === null || v === undefined) return ''
  if (v instanceof TruncatedCell) return v.toString()
  if (typeof v === 'bigint') return v.toString()
  if (typeof v === 'object') return compactJson(v, 10_000)
  return String(v)
}

export function isTruncated(v: unknown): v is TruncatedCell {
  return v instanceof TruncatedCell
}
