<script lang="ts">
  import CellView from './CellView.svelte'
  import { DEFAULT_LABELS, format, type DataStudioLabels } from '../core/strings'
  import type { Feature } from '../core/types'

  let {
    rowNumber,
    values,
    features,
    onClose,
    labels = DEFAULT_LABELS,
  }: {
    rowNumber: number
    values: readonly (readonly [string, unknown])[]
    features: Feature[]
    onClose: () => void
    labels?: DataStudioLabels
  } = $props()

  const byName = $derived(new Map(features.map(f => [f.name, f])))

  let panelEl = $state<HTMLElement | null>(null)

  /**
   * Focus trap: when the panel is open, Tab/Shift+Tab cycle within it.
   * Also handle Escape to close.
   */
  function onKeydown(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      e.preventDefault()
      onClose()
      return
    }
    if (e.key !== 'Tab') return

    const panel = panelEl
    if (!panel) return

    const focusable = Array.from(
      panel.querySelectorAll<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      ),
    ).filter(el => !el.hasAttribute('disabled'))

    if (focusable.length === 0) return

    const first = focusable[0]!
    const last = focusable[focusable.length - 1]!

    if (e.shiftKey) {
      if (document.activeElement === first) {
        e.preventDefault()
        last.focus()
      }
    } else {
      if (document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }
  }

  // Auto-focus the close button when the panel opens
  $effect(() => {
    if (panelEl && typeof window !== 'undefined') {
      const btn = panelEl.querySelector<HTMLButtonElement>('button')
      btn?.focus()
    }
  })
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_to_interactive_role -->
<aside
  class="ds-detail"
  aria-label={format(labels.rowTitle, { n: rowNumber })}
  aria-modal="true"
  role="dialog"
  bind:this={panelEl}
  onkeydown={onKeydown}
>
  <header>
    <strong>{format(labels.rowTitle, { n: rowNumber.toLocaleString() })}</strong>
    <button class="ds-btn" onclick={onClose} aria-label={labels.close}>✕</button>
  </header>
  <dl>
    {#each values as [name, value] (name)}
      <div>
        <dt>{name}</dt>
        <dd class="ds-detail-dd">
          {#if byName.get(name)}
            <CellView feature={byName.get(name)!} {value} expanded {labels} />
          {:else}
            {String(value)}
          {/if}
        </dd>
      </div>
    {/each}
  </dl>
</aside>

<style>
  .ds-detail {
    position: absolute;
    top: 0; right: 0; bottom: 0;
    width: min(440px, 90%);
    background: var(--ds-bg);
    border-left: 1px solid var(--ds-border);
    box-shadow: -8px 0 24px rgba(0,0,0,.12);
    overflow: auto;
    z-index: 5;
    display: flex;
    flex-direction: column;
  }
  .ds-detail header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 8px 12px;
    position: sticky;
    top: 0;
    background: var(--ds-bg);
    border-bottom: 1px solid var(--ds-border);
    flex-shrink: 0;
  }
  .ds-detail dl { margin: 0; padding: 8px 12px; flex: 1; }
  .ds-detail dt { color: var(--ds-muted); font-size: 12px; margin-top: 10px; font-weight: 500; }
  .ds-detail-dd {
    margin: 2px 0 0;
    word-break: break-word;
    white-space: pre-wrap;
    max-height: 320px;
    overflow-y: auto;
    overflow-x: hidden;
  }
  /* Full-size images in detail get bounded height */
  .ds-detail-dd :global(.ds-img-full) {
    max-height: 280px;
    object-fit: contain;
  }
  /* JSON code blocks: horizontal scroll instead of overflow */
  .ds-detail-dd :global(.ds-json) {
    display: block;
    max-height: 300px;
    overflow: auto;
    white-space: pre;
  }
</style>
