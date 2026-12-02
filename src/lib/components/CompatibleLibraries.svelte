<script lang="ts">
  import type { ViewerClient } from '../core/client'
  import { DEFAULT_LABELS, type DataStudioLabels } from '../core/strings'
  import type { CompatibleLibrary, CompatibleLibrariesResponse } from '../core/types'

  let {
    dataset,
    config = undefined,
    client,
    labels = DEFAULT_LABELS,
  }: {
    dataset: string
    config?: string
    client: ViewerClient
    labels?: DataStudioLabels
  } = $props()

  let data = $state<CompatibleLibrariesResponse | undefined>(undefined)
  let loading = $state(false)
  let error = $state<string | undefined>(undefined)
  let selectedLib = $state<string | undefined>(undefined)
  let copied = $state(false)

  $effect(() => {
    if (typeof window === 'undefined') return
    const d = dataset
    const c = client
    loading = true
    data = undefined
    error = undefined
    selectedLib = undefined
    let live = true
    c.compatibleLibraries(d).then(
      r => {
        if (!live) return
        data = r
        loading = false
        // Default to the first library
        if (r.libraries.length > 0) selectedLib = r.libraries[0]!.library
      },
      e => {
        if (!live) return
        error = e instanceof Error ? e.message : String(e)
        loading = false
      },
    )
    return () => { live = false }
  })

  const libs = $derived(data?.libraries ?? [])

  const activeCodes = $derived.by(() => {
    if (!selectedLib) return []
    const lib = libs.find(l => l.library === selectedLib)
    if (!lib) return []
    // If a config is specified, prefer that config's code; otherwise show all
    if (config) {
      const specific = lib.loading_codes.find(c => c.config_name === config)
      if (specific) return [specific]
    }
    return lib.loading_codes
  })

  const selectedCode = $derived(activeCodes[0]?.code ?? '')

  async function copyCode(): Promise<void> {
    if (!selectedCode) return
    try {
      await navigator.clipboard.writeText(selectedCode)
      copied = true
      setTimeout(() => { copied = false }, 2000)
    } catch {
      // Fallback
      const inp = document.createElement('textarea')
      inp.value = selectedCode
      document.body.appendChild(inp)
      inp.select()
      document.execCommand('copy')
      inp.remove()
      copied = true
      setTimeout(() => { copied = false }, 2000)
    }
  }

  /** Human-readable library name */
  function libLabel(lib: CompatibleLibrary): string {
    const names: Record<string, string> = {
      datasets: '🤗 Datasets',
      pandas: 'Pandas',
      polars: 'Polars',
      mlcroissant: 'Croissant',
      dask: 'Dask',
    }
    return names[lib.library] ?? lib.library
  }
</script>

<div class="ds-libs" aria-label={labels.compatibleLibrariesTitle}>
  {#if loading}
    <div class="ds-skeleton">{labels.loading}</div>
  {:else if error || !data || libs.length === 0}
    <!-- silently show nothing if no compatible libraries -->
  {:else}
    <div class="ds-libs-tabs" role="tablist" aria-label="Library">
      {#each libs as lib (lib.library)}
        <button
          role="tab"
          aria-selected={selectedLib === lib.library}
          class={`ds-libs-tab${selectedLib === lib.library ? ' on' : ''}`}
          onclick={() => { selectedLib = lib.library }}
        >
          {libLabel(lib)}
        </button>
      {/each}
    </div>

    {#if selectedCode}
      <div class="ds-libs-code-wrap">
        <pre class="ds-libs-code"><code>{selectedCode}</code></pre>
        <button
          class="ds-btn ds-libs-copy"
          onclick={() => void copyCode()}
          title="Copy code"
          aria-label="Copy code"
        >
          {copied ? '✓' : '⎘'}
        </button>
      </div>

      {#if activeCodes.length > 1}
        <div class="ds-libs-configs">
          {#each activeCodes as c (c.config_name)}
            <span class="ds-libs-config">{c.config_name}</span>
          {/each}
        </div>
      {/if}
    {/if}
  {/if}
</div>

<style>
  .ds-libs {
    border-top: 1px solid var(--ds-border);
    background: var(--ds-panel);
    font-size: 13px;
  }
  .ds-libs-tabs {
    display: flex;
    gap: 2px;
    padding: 6px 8px 0;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .ds-libs-tabs::-webkit-scrollbar { display: none; }
  .ds-libs-tab {
    border: 0;
    background: transparent;
    color: var(--ds-muted);
    padding: 4px 10px;
    border-radius: 4px 4px 0 0;
    cursor: pointer;
    font: inherit;
    font-size: 12px;
    white-space: nowrap;
    border-bottom: 2px solid transparent;
  }
  .ds-libs-tab.on {
    color: var(--ds-fg);
    border-bottom-color: var(--ds-accent);
    background: var(--ds-bg);
  }
  .ds-libs-tab:hover:not(.on) { color: var(--ds-fg); }
  .ds-libs-code-wrap {
    position: relative;
    background: var(--ds-bg);
    border-top: 1px solid var(--ds-border);
    margin: 0;
  }
  .ds-libs-code {
    margin: 0;
    padding: 10px 36px 10px 14px;
    overflow-x: auto;
    font: 12px/1.5 ui-monospace, monospace;
    color: var(--ds-fg);
    background: transparent;
    white-space: pre;
  }
  .ds-libs-copy {
    position: absolute;
    top: 6px;
    right: 6px;
    padding: 2px 7px;
    font-size: 12px;
    background: var(--ds-panel);
  }
  .ds-libs-configs {
    display: flex;
    gap: 4px;
    flex-wrap: wrap;
    padding: 4px 10px 6px;
    border-top: 1px solid var(--ds-border);
  }
  .ds-libs-config {
    font-size: 11px;
    color: var(--ds-muted);
    background: var(--ds-panel);
    border: 1px solid var(--ds-border);
    border-radius: 3px;
    padding: 1px 5px;
  }
</style>
