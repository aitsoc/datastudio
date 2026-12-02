<script lang="ts">
  import { cellKind, compactJson } from '../core/cells'
  import { TruncatedCell } from '../core/source'
  import { DEFAULT_LABELS, type DataStudioLabels } from '../core/strings'
  import type { Feature } from '../core/types'

  let {
    feature,
    value,
    expanded = false,
    labels = DEFAULT_LABELS,
    /** Active search query — used to highlight matching text in string cells */
    searchQuery = '',
  }: {
    feature: Feature
    value: unknown
    expanded?: boolean
    labels?: DataStudioLabels
    searchQuery?: string
  } = $props()

  const kind = $derived(cellKind(feature.type))
  const isNull = $derived(value === null || value === undefined)
  const truncated = $derived(value instanceof TruncatedCell)

  // image
  const imgSrc = $derived.by(() => {
    const v = value as { src?: string; path?: string } | undefined
    return v?.src ?? v?.path
  })
  const imgWidth = $derived.by(() => {
    const v = value as { width?: number } | undefined
    return v?.width
  })
  const imgHeight = $derived.by(() => {
    const v = value as { height?: number } | undefined
    return v?.height
  })
  const imgTitle = $derived.by(() => {
    if (imgWidth != null && imgHeight != null) return `${imgWidth}×${imgHeight}`
    return undefined
  })

  // audio / video share the same path/src shape
  const audioSrc = $derived.by(() => {
    const v = (Array.isArray(value) ? value[0] : value) as { src?: string; path?: string } | undefined
    return v?.src ?? v?.path
  })
  const videoSrc = $derived.by(() => {
    const v = value as { src?: string; path?: string } | undefined
    return v?.src ?? v?.path
  })

  // ClassLabel
  const labelName = $derived.by(() => {
    const names = (feature.type as { names?: string[] }).names
    const idx = Number(value)
    return names?.[idx] ?? String(value)
  })

  // Array shape (Array2D/3D/4D/5D)
  const arrayShape = $derived.by(() => {
    const t = feature.type as { shape?: number[] }
    if (!t?.shape) return ''
    return t.shape.join('×')
  })

  // PDF page count
  const pdfPages = $derived.by(() => {
    const v = value as { num_pages?: number; page_count?: number; pages?: number } | undefined
    return v?.num_pages ?? v?.page_count ?? v?.pages
  })

  /**
   * SECURITY: highlight() is safe — it escapes all user/backend content via escHtml()
   * before interpolating only trusted <mark> tags. No unescaped backend data is inserted.
   *
   * Build HTML with search term highlighted.
   * Uses a simple case-insensitive replace; never executes the HTML.
   */
  function highlight(text: string, query: string): string {
    if (!query || !text) return escHtml(text)
    const escaped = escHtml(text)
    const escapedQuery = escHtml(query).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    try {
      return escaped.replace(
        new RegExp(escapedQuery, 'gi'),
        m => `<mark class="ds-highlight">${m}</mark>`,
      )
    } catch {
      return escaped
    }
  }

  function escHtml(s: string): string {
    return s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;')
  }

  const textValue = $derived(typeof value === 'string' ? value : value instanceof TruncatedCell ? value.toString() : null)
  const highlightedHtml = $derived(
    textValue !== null && searchQuery
      ? highlight(textValue.slice(0, expanded ? undefined : 500), searchQuery)
      : null,
  )
</script>

{#if isNull}
  {#if kind === 'image'}
    <span class="ds-null ds-media-null">{labels.noImage}</span>
  {:else if kind === 'audio'}
    <span class="ds-null ds-media-null">{labels.noAudio}</span>
  {:else if kind === 'video'}
    <span class="ds-null ds-media-null">{labels.noVideo}</span>
  {:else}
    <span class="ds-null">{labels.nullValue}</span>
  {/if}
{:else if truncated}
  <span class="ds-trunc" title={labels.truncatedTitle}>
    {String((value as TruncatedCell).toString()).slice(0, expanded ? undefined : 300)}<em class="ds-badge">{labels.truncatedBadge}</em>
  </span>
{:else if kind === 'image'}
  {#if imgSrc}
    <img
      class={expanded ? 'ds-img-full' : 'ds-img'}
      src={imgSrc}
      alt=""
      loading="lazy"
      decoding="async"
      title={imgTitle}
      width={expanded ? imgWidth : undefined}
      height={expanded ? imgHeight : undefined}
    />
  {:else}
    <span class="ds-null ds-media-null">{labels.noImage}</span>
  {/if}
{:else if kind === 'audio'}
  {#if audioSrc}
    <audio class="ds-audio" controls preload="none" src={audioSrc}></audio>
  {:else}
    <span class="ds-null ds-media-null">{labels.noAudio}</span>
  {/if}
{:else if kind === 'video'}
  {#if videoSrc}
    <video class="ds-video" controls preload="none" src={videoSrc}>
      <track kind="captions" />
    </video>
  {:else}
    <span class="ds-null ds-media-null">{labels.noVideo}</span>
  {/if}
{:else if kind === 'pdf'}
  <span class="ds-badge ds-pdf-badge">
    {labels.pdfBadge}{pdfPages != null ? ` · ${pdfPages}p` : ''}
  </span>
{:else if kind === 'mesh'}
  <span class="ds-badge ds-mesh-badge">{labels.meshBadge}</span>
{:else if kind === 'array'}
  <span class="ds-array-preview">
    <em class="ds-badge">{labels.arrayBadge.replace('{shape}', arrayShape)}</em>
    <code class="ds-json">{compactJson(value, expanded ? 2000 : 120)}</code>
  </span>
{:else if kind === 'translation'}
  <code class="ds-json">{expanded ? JSON.stringify(value, null, 2) : compactJson(value)}</code>
{:else if kind === 'json'}
  <code class="ds-json ds-json-block">{expanded ? JSON.stringify(value, null, 2) : compactJson(value)}</code>
{:else if kind === 'label'}
  <span class="ds-label">{labelName}</span>
{:else if kind === 'bool'}
  <span class="ds-bool">{String(value)}</span>
{:else if kind === 'number'}
  <span class="ds-num">{String(value)}</span>
{:else if kind === 'nested'}
  <code class="ds-json">{expanded ? JSON.stringify(value, null, 2) : compactJson(value)}</code>
{:else if kind === 'binary'}
  <span class="ds-null">{labels.binaryValue}</span>
{:else if highlightedHtml !== null}
  <!-- Text cell with active search: render highlighted HTML safely -->
  <!-- eslint-disable-next-line svelte/no-at-html-tags -->
  {@html highlightedHtml}
{:else}
  {String(value)}
{/if}

<style>
  .ds-video {
    max-width: 100%;
    max-height: 240px;
    display: block;
  }
  .ds-array-preview {
    display: flex;
    align-items: baseline;
    gap: 6px;
    flex-wrap: wrap;
  }
  .ds-pdf-badge {
    background: color-mix(in srgb, #2563eb 15%, transparent);
    color: #2563eb;
    border: 1px solid color-mix(in srgb, #2563eb 30%, transparent);
    font-style: normal;
    padding: 1px 6px;
    border-radius: 3px;
    font-size: 11px;
  }
  .ds-mesh-badge {
    background: color-mix(in srgb, var(--ds-muted) 15%, transparent);
    color: var(--ds-muted);
    border: 1px solid color-mix(in srgb, var(--ds-muted) 30%, transparent);
    font-style: normal;
    padding: 1px 6px;
    border-radius: 3px;
    font-size: 11px;
  }
  .ds-json-block {
    white-space: pre-wrap;
    word-break: break-word;
  }
  .ds-media-null {
    opacity: 0.5;
    font-style: italic;
  }
  /* Search result highlight */
  :global(.ds-highlight) {
    background: color-mix(in srgb, #f59e0b 35%, transparent);
    color: inherit;
    border-radius: 2px;
    padding: 0 1px;
  }
</style>
