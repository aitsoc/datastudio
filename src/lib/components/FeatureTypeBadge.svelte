<script lang="ts">
  import { DEFAULT_LABELS, type DataStudioLabels } from '../core/strings'
  import type { FeatureType } from '../core/types'

  let {
    type,
    labels = DEFAULT_LABELS,
  }: { type: FeatureType; labels?: DataStudioLabels } = $props()

  /**
   * Derive the display label for a FeatureType.
   * Mirrors official HF Data Studio column header badge behaviour.
   */
  function badgeText(t: FeatureType, lbls: DataStudioLabels): string {
    if (Array.isArray(t)) return lbls.columnTypeBadgeStruct
    if (typeof t !== 'object' || t === null) return lbls.columnTypeBadgeUnknown
    const ft = t as { _type?: string; dtype?: string; feature?: FeatureType; shape?: number[] }

    switch (ft._type) {
      case 'Value':
        return ft.dtype ? lbls.columnTypeBadgeValue.replace('{dtype}', ft.dtype) : 'Value'
      case 'ClassLabel':
        return lbls.columnTypeBadgeClassLabel
      case 'Image':
        return lbls.columnTypeBadgeImage
      case 'Audio':
        return lbls.columnTypeBadgeAudio
      case 'Video':
        return lbls.columnTypeBadgeVideo
      case 'Sequence':
        return ft.feature
          ? `${lbls.columnTypeBadgeSequence}[${badgeText(ft.feature, lbls)}]`
          : lbls.columnTypeBadgeSequence
      case 'List':
        return ft.feature
          ? `${lbls.columnTypeBadgeList}[${badgeText(ft.feature, lbls)}]`
          : lbls.columnTypeBadgeList
      case 'LargeList':
        return ft.feature
          ? `${lbls.columnTypeBadgeLargeList}[${badgeText(ft.feature, lbls)}]`
          : lbls.columnTypeBadgeLargeList
      case 'Translation':
      case 'TranslationVariableLanguages':
        return lbls.columnTypeBadgeTranslation
      case 'Array2D':
      case 'Array3D':
      case 'Array4D':
      case 'Array5D':
        return ft.shape ? `${lbls.columnTypeBadgeArray}[${ft.shape.join('×')}]` : lbls.columnTypeBadgeArray
      case 'Pdf':
        return lbls.columnTypeBadgePdf
      case 'Mesh':
        return lbls.columnTypeBadgeMesh
      default: {
        // plain object without _type → struct (feature dict)
        if (ft._type === undefined) return lbls.columnTypeBadgeStruct
        return lbls.columnTypeBadgeUnknown
      }
    }
  }

  const text = $derived(badgeText(type, labels))

  /**
   * Assign a stable colour category so related types share a consistent hue
   * without needing per-name CSS rules.
   */
  function colorClass(t: FeatureType): string {
    if (Array.isArray(t)) return 'ds-ftbadge--struct'
    if (typeof t !== 'object' || t === null) return 'ds-ftbadge--unknown'
    const ft = t as { _type?: string }
    switch (ft._type) {
      case 'Value': return 'ds-ftbadge--value'
      case 'ClassLabel': return 'ds-ftbadge--class'
      case 'Image':
      case 'Audio':
      case 'Video': return 'ds-ftbadge--media'
      case 'Sequence':
      case 'List':
      case 'LargeList': return 'ds-ftbadge--list'
      case 'Translation':
      case 'TranslationVariableLanguages': return 'ds-ftbadge--translation'
      case 'Array2D':
      case 'Array3D':
      case 'Array4D':
      case 'Array5D': return 'ds-ftbadge--array'
      case 'Pdf':
      case 'Mesh': return 'ds-ftbadge--special'
      default: return 'ds-ftbadge--struct'
    }
  }

  const cls = $derived(colorClass(type))
</script>

<span class={`ds-ftbadge ${cls}`} aria-label={text}>{text}</span>

<style>
  .ds-ftbadge {
    display: inline-block;
    font-size: 10px;
    font-family: var(--ds-font-mono, ui-monospace, monospace);
    line-height: 1;
    padding: 1px 5px 2px;
    border-radius: 3px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 100%;
    vertical-align: middle;
    /* default neutral */
    background: var(--ds-badge-bg, color-mix(in srgb, var(--ds-fg, #111) 8%, transparent));
    color: var(--ds-muted, #6b7280);
    border: 1px solid var(--ds-border, #e5e7eb);
  }

  /* colour variants */
  .ds-ftbadge--value {
    background: var(--ds-badge-value-bg, color-mix(in srgb, #6366f1 10%, transparent));
    color: var(--ds-badge-value-fg, #4338ca);
    border-color: var(--ds-badge-value-border, color-mix(in srgb, #6366f1 25%, transparent));
  }
  .ds-ftbadge--class {
    background: var(--ds-badge-class-bg, color-mix(in srgb, #f59e0b 10%, transparent));
    color: var(--ds-badge-class-fg, #b45309);
    border-color: var(--ds-badge-class-border, color-mix(in srgb, #f59e0b 25%, transparent));
  }
  .ds-ftbadge--media {
    background: var(--ds-badge-media-bg, color-mix(in srgb, #10b981 10%, transparent));
    color: var(--ds-badge-media-fg, #047857);
    border-color: var(--ds-badge-media-border, color-mix(in srgb, #10b981 25%, transparent));
  }
  .ds-ftbadge--list {
    background: var(--ds-badge-list-bg, color-mix(in srgb, #3b82f6 10%, transparent));
    color: var(--ds-badge-list-fg, #1d4ed8);
    border-color: var(--ds-badge-list-border, color-mix(in srgb, #3b82f6 25%, transparent));
  }
  .ds-ftbadge--translation {
    background: var(--ds-badge-translation-bg, color-mix(in srgb, #8b5cf6 10%, transparent));
    color: var(--ds-badge-translation-fg, #6d28d9);
    border-color: var(--ds-badge-translation-border, color-mix(in srgb, #8b5cf6 25%, transparent));
  }
  .ds-ftbadge--array {
    background: var(--ds-badge-array-bg, color-mix(in srgb, #ec4899 10%, transparent));
    color: var(--ds-badge-array-fg, #be185d);
    border-color: var(--ds-badge-array-border, color-mix(in srgb, #ec4899 25%, transparent));
  }
  .ds-ftbadge--special {
    background: var(--ds-badge-special-bg, color-mix(in srgb, #64748b 10%, transparent));
    color: var(--ds-badge-special-fg, #334155);
    border-color: var(--ds-badge-special-border, color-mix(in srgb, #64748b 25%, transparent));
  }
  .ds-ftbadge--struct {
    background: var(--ds-badge-struct-bg, color-mix(in srgb, #71717a 10%, transparent));
    color: var(--ds-badge-struct-fg, #3f3f46);
    border-color: var(--ds-badge-struct-border, color-mix(in srgb, #71717a 25%, transparent));
  }
  .ds-ftbadge--unknown {
    opacity: 0.6;
  }
</style>
