<script lang="ts">
  import type { ViewerClient } from '../core/client'
  import { DEFAULT_LABELS, type DataStudioLabels } from '../core/strings'
  import type { CroissantCrumbsResponse, CroissantDistribution } from '../core/types'

  let {
    dataset,
    client,
    labels = DEFAULT_LABELS,
  }: {
    dataset: string
    client: ViewerClient
    labels?: DataStudioLabels
  } = $props()

  let data = $state<CroissantCrumbsResponse | undefined>(undefined)
  let loading = $state(false)
  let error = $state<string | undefined>(undefined)

  $effect(() => {
    if (typeof window === 'undefined') return
    const d = dataset
    const c = client
    loading = true
    data = undefined
    error = undefined
    let live = true
    // Request truncated version (full=false) so we don't pull huge RecordSets
    c.croissantCrumbs(d, false).then(
      r => { if (live) { data = r; loading = false } },
      e => { if (live) { error = e instanceof Error ? e.message : String(e); loading = false } },
    )
    return () => { live = false }
  })

  // Normalize license: can be a string or string[]
  const licenses = $derived.by(() => {
    if (!data?.license) return []
    return Array.isArray(data.license) ? data.license : [data.license]
  })

  // Normalize keywords
  const keywords = $derived.by(() => {
    if (!data?.keywords) return []
    return Array.isArray(data.keywords) ? data.keywords : [data.keywords]
  })

  // Filter distributions to only file-like entries (not RecordSets)
  const distributions = $derived.by((): CroissantDistribution[] => {
    if (!data?.distribution) return []
    return (data.distribution as CroissantDistribution[]).filter(
      d => d['@type'] === 'cr:FileObject' || d['@type'] === 'cr:FileSet' || d.contentUrl,
    ).slice(0, 20) // cap to avoid huge lists
  })
</script>

<div class="ds-croissant" aria-label={labels.croissantTitle}>
  <div class="ds-croissant-header">
    <span class="ds-croissant-icon" aria-hidden="true">🥐</span>
    <span class="ds-croissant-title">{labels.croissantTitle}</span>
    {#if data?.url}
      <a class="ds-croissant-link" href={data.url} target="_blank" rel="noopener noreferrer">
        View on Hub ↗
      </a>
    {/if}
  </div>

  {#if loading}
    <div class="ds-skeleton ds-croissant-loading">Loading Croissant metadata…</div>
  {:else if error}
    <div class="ds-croissant-unavailable">Croissant metadata unavailable.</div>
  {:else if data}
    <div class="ds-croissant-body">
      {#if data.description}
        <p class="ds-croissant-desc">{data.description}</p>
      {/if}

      {#if licenses.length > 0}
        <div class="ds-croissant-row">
          <span class="ds-croissant-key">License</span>
          <span class="ds-croissant-val">
            {#each licenses as lic, i (i)}
              {#if i > 0}, {/if}
              <code class="ds-croissant-code">{lic}</code>
            {/each}
          </span>
        </div>
      {/if}

      {#if keywords.length > 0}
        <div class="ds-croissant-row">
          <span class="ds-croissant-key">Keywords</span>
          <span class="ds-croissant-val ds-croissant-tags">
            {#each keywords as kw (kw)}
              <span class="ds-croissant-tag">{kw}</span>
            {/each}
          </span>
        </div>
      {/if}

      {#if data.datePublished || data.dateModified}
        <div class="ds-croissant-row">
          <span class="ds-croissant-key">Published</span>
          <span class="ds-croissant-val">
            {data.datePublished ?? data.dateModified}
          </span>
        </div>
      {/if}

      {#if distributions.length > 0}
        <div class="ds-croissant-section">
          <div class="ds-croissant-key">Files</div>
          <ul class="ds-croissant-files">
            {#each distributions as dist (dist.name ?? dist.contentUrl)}
              <li class="ds-croissant-file">
                {#if dist.contentUrl}
                  <a class="ds-croissant-link" href={String(dist.contentUrl)} target="_blank" rel="noopener noreferrer">
                    {dist.name ?? dist.contentUrl}
                  </a>
                {:else}
                  <span>{dist.name}</span>
                {/if}
                {#if dist.encodingFormat}
                  <code class="ds-croissant-code">{dist.encodingFormat}</code>
                {/if}
              </li>
            {/each}
          </ul>
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .ds-croissant {
    border: 1px solid var(--ds-border);
    border-radius: 6px;
    overflow: hidden;
    font-size: 13px;
  }
  .ds-croissant-header {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 8px 12px;
    background: var(--ds-panel);
    border-bottom: 1px solid var(--ds-border);
  }
  .ds-croissant-icon { font-size: 16px; }
  .ds-croissant-title { font-weight: 600; flex: 1; }
  .ds-croissant-link {
    color: var(--ds-accent);
    text-decoration: none;
    font-size: 12px;
  }
  .ds-croissant-link:hover { text-decoration: underline; }
  .ds-croissant-loading, .ds-croissant-unavailable {
    padding: 12px;
    color: var(--ds-muted);
  }
  .ds-croissant-body { padding: 10px 12px; }
  .ds-croissant-desc {
    margin: 0 0 10px;
    color: var(--ds-fg);
    line-height: 1.5;
    max-height: 80px;
    overflow: hidden;
    text-overflow: ellipsis;
    display: -webkit-box;
    line-clamp: 3;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
  }
  .ds-croissant-row {
    display: flex;
    gap: 8px;
    align-items: flex-start;
    margin-bottom: 6px;
  }
  .ds-croissant-key {
    color: var(--ds-muted);
    min-width: 72px;
    flex-shrink: 0;
    font-size: 12px;
    padding-top: 2px;
  }
  .ds-croissant-val { flex: 1; min-width: 0; }
  .ds-croissant-code {
    font-family: var(--ds-font-mono, ui-monospace, monospace);
    font-size: 11px;
    background: var(--ds-panel);
    border: 1px solid var(--ds-border);
    border-radius: 3px;
    padding: 1px 4px;
  }
  .ds-croissant-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .ds-croissant-tag {
    background: color-mix(in srgb, var(--ds-accent) 12%, transparent);
    color: var(--ds-accent);
    border-radius: 10px;
    padding: 1px 8px;
    font-size: 11px;
  }
  .ds-croissant-section { margin-top: 8px; }
  .ds-croissant-files {
    list-style: none;
    margin: 4px 0 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .ds-croissant-file {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
</style>
