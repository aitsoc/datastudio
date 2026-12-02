import { get, writable, type Readable } from 'svelte/store'
import type { StudioState } from './types'

export const INITIAL: StudioState = { page: 0, query: { search: '', where: '' }, mode: 'table' }

/**
 * URL keys, aligned with the official viewer link style:
 * `?p=` page, `?row=` row, plus `config`, `split`, `q`, `where`, `sort`, `sql`.
 */
export function readUrl(search: string): Partial<StudioState> {
  const u = new URLSearchParams(search)
  const sort = u.get('sort')
  const m = sort?.match(/^(.*?)(?::(asc|desc))?$/)
  return {
    config: u.get('config') ?? undefined,
    split: u.get('split') ?? undefined,
    page: Math.max(0, Number(u.get('p') ?? 0) || 0),
    row: u.has('row') ? Number(u.get('row')) : undefined,
    mode: u.get('sql') !== null ? 'sql' : 'table',
    sql: u.get('sql') ?? undefined,
    query: {
      search: u.get('q') ?? '',
      where: u.get('where') ?? '',
      sort: m?.[1] ? { column: decodeURIComponent(m[1]), direction: m[2] === 'desc' ? 'descending' : 'ascending' } : undefined,
    },
  }
}

export function writeUrl(s: StudioState): string {
  const u = new URLSearchParams()
  if (s.config) u.set('config', s.config)
  if (s.split) u.set('split', s.split)
  if (s.page) u.set('p', String(s.page))
  if (s.row !== undefined) u.set('row', String(s.row))
  if (s.query.search) u.set('q', s.query.search)
  if (s.query.where) u.set('where', s.query.where)
  if (s.query.sort) u.set('sort', `${encodeURIComponent(s.query.sort.column)}:${s.query.sort.direction === 'descending' ? 'desc' : 'asc'}`)
  if (s.mode === 'sql') u.set('sql', s.sql ?? '')
  return u.toString()
}

export interface StudioStateStore extends Readable<StudioState> {
  update: (patch: Partial<StudioState> | ((s: StudioState) => Partial<StudioState>)) => void
  set: (s: StudioState) => void
  /** attach `popstate` listener; returns detach */
  attachUrlListener: () => () => void
}

/**
 * Svelte store. Uncontrolled by default; URL sync via `history.replaceState`.
 * For controlled mode, pass `onStateChange` and reset externally.
 */
export function createStudioState(opts: {
  onStateChange?: (s: StudioState) => void
  syncUrl?: boolean
  defaults?: Partial<StudioState>
} = {}): StudioStateStore {
  const { onStateChange, syncUrl, defaults } = opts
  const inner = writable<StudioState>({
    ...INITIAL,
    ...defaults,
    ...(syncUrl && typeof location !== 'undefined' ? readUrl(location.search) : {}),
  })

  function sync(state: StudioState): void {
    if (!syncUrl || typeof location === 'undefined') return
    const qs = writeUrl(state)
    const url = `${location.pathname}${qs ? `?${qs}` : ''}${location.hash}`
    if (url !== `${location.pathname}${location.search}${location.hash}`) history.replaceState(null, '', url)
  }

  const subscribe = inner.subscribe

  return {
    subscribe,
    update(patch) {
      inner.update(cur => {
        const next = { ...cur, ...(typeof patch === 'function' ? patch(cur) : patch) }
        onStateChange?.(next)
        sync(next)
        return next
      })
    },
    set(s) {
      inner.set(s)
      onStateChange?.(s)
      sync(s)
    },
    attachUrlListener() {
      if (!syncUrl || typeof window === 'undefined') return () => {}
      const onPop = () => inner.update(prev => ({ ...prev, ...readUrl(location.search) }))
      window.addEventListener('popstate', onPop)
      return () => window.removeEventListener('popstate', onPop)
    },
  }
}

/** read current value without subscribing */
export function studioStateValue(store: StudioStateStore): StudioState {
  return get(store)
}
