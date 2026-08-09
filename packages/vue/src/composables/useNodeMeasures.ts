// useNodeMeasures: ResizeObserver-based node measurement pipeline.
//
// Observes rendered node DOM elements (identified by data-node-id attribute),
// reports measured sizes to the editor for layout computation. Debounced 50ms.

import { onUnmounted, watchEffect, toValue } from 'vue'
import type { MaybeRefOrGetter, Ref } from 'vue'
import type { MindmapEditor, NodeMeasure, NodeMeasures } from '@mindmaplib/core'

const DEBOUNCE_MS = 50
const DEFAULT_MEASURE: NodeMeasure = { width: 120, height: 40 }

function sizeFromBox(
  box: ResizeObserverSize | readonly ResizeObserverSize[] | undefined,
): NodeMeasure | null {
  const first = Array.isArray(box) ? box[0] : box
  if (!first) return null
  return {
    width: Math.round(first.inlineSize),
    height: Math.round(first.blockSize),
  }
}

function numericStyle(style: CSSStyleDeclaration, property: string): number {
  const value = Number.parseFloat(style.getPropertyValue(property))
  return Number.isFinite(value) ? value : 0
}

function measureBorderBox(
  el: HTMLElement,
  contentRect?: DOMRectReadOnly,
  borderBox?: ResizeObserverSize | readonly ResizeObserverSize[],
): NodeMeasure {
  const observedBorderBox = sizeFromBox(borderBox)
  if (observedBorderBox) return observedBorderBox

  if (el.offsetWidth > 0 || el.offsetHeight > 0) {
    return {
      width: Math.round(el.offsetWidth) || DEFAULT_MEASURE.width,
      height: Math.round(el.offsetHeight) || DEFAULT_MEASURE.height,
    }
  }

  if (contentRect) {
    const style = window.getComputedStyle(el)
    const width =
      contentRect.width +
      numericStyle(style, 'padding-left') +
      numericStyle(style, 'padding-right') +
      numericStyle(style, 'border-left-width') +
      numericStyle(style, 'border-right-width')
    const height =
      contentRect.height +
      numericStyle(style, 'padding-top') +
      numericStyle(style, 'padding-bottom') +
      numericStyle(style, 'border-top-width') +
      numericStyle(style, 'border-bottom-width')
    if (width > 0 || height > 0) {
      const rect = el.getBoundingClientRect()
      return {
        width: Math.round(Math.max(width, rect.width)) || DEFAULT_MEASURE.width,
        height:
          Math.round(Math.max(height, rect.height)) || DEFAULT_MEASURE.height,
      }
    }
  }

  const rect = el.getBoundingClientRect()
  return {
    width: Math.round(rect.width) || DEFAULT_MEASURE.width,
    height: Math.round(rect.height) || DEFAULT_MEASURE.height,
  }
}

/**
 * Observe rendered node DOM elements and report sizes to the editor.
 * The observer re-scans when the set of visible nodes changes.
 *
 * `editorRef` accepts a direct MindmapEditor, a ref, or a getter so that a
 * runtime prop swap (e.g. CanvasView `setProps({ editor })`) rebinds the
 * measurement pipeline to the new editor without remounting. All state —
 * observer, mutation observer, debounce timer, pending/known measures — is
 * bound to a single reactive lifecycle keyed on `toValue(editorRef)` + the
 * container element. When either changes the old lifecycle is fully torn down
 * (observers disconnected, timer cleared, maps emptied) and a fresh one starts,
 * so reports only ever go to the current editor.
 *
 * `containerRef` is a template ref to the container element. If the container
 * or ResizeObserver is unavailable (e.g. non-browser test environment), the
 * function is a safe no-op.
 */
export function useNodeMeasures(
  editorRef: MaybeRefOrGetter<MindmapEditor>,
  containerRef: Ref<HTMLElement | null>,
): void {
  let observer: ResizeObserver | null = null
  let mutationObserver: MutationObserver | null = null
  let debounceTimer: ReturnType<typeof setTimeout> | null = null

  // Single reactive lifecycle: depends on BOTH the editor source and the
  // container element. When either changes, Vue re-runs this effect after
  // invoking the previous onCleanup — which tears down the old observer,
  // mutation observer, timer, and measure maps as one atomic unit. This
  // eliminates the order-dependent reset bug where the observer effect could
  // read stale knownMeasures before the reset effect emptied it.
  watchEffect((onCleanup) => {
    const editor = toValue(editorRef)
    const container = containerRef.value

    // Capture fresh state for this lifecycle. These locals are closed over by
    // all callbacks below so they are scoped to this editor/container binding.
    const localPending: NodeMeasures = {}
    const localKnown: NodeMeasures = {}

    if (!container) return
    if (typeof ResizeObserver === 'undefined') return

    const debouncedFlush = (): void => {
      if (debounceTimer) clearTimeout(debounceTimer)
      debounceTimer = setTimeout(() => {
        const measures = { ...localPending }
        for (const key of Object.keys(localPending)) {
          delete localPending[key]
        }
        Object.assign(localKnown, measures)
        editor.setNodeMeasures({ ...localKnown })
      }, DEBOUNCE_MS)
    }

    const handleResize = (entries: ResizeObserverEntry[]): void => {
      for (const entry of entries) {
        const el = entry.target as HTMLElement
        const nodeId = el.getAttribute('data-node-id')
        if (!nodeId) continue
        localPending[nodeId] = measureBorderBox(
          el,
          entry.contentRect,
          entry.borderBoxSize,
        )
      }
      debouncedFlush()
    }

    const observeNodes = (): void => {
      if (!container || !observer) return
      let changed = false
      const nodeEls = container.querySelectorAll<HTMLElement>('[data-node-id]')
      nodeEls.forEach((el) => {
        observer!.observe(el)
        const nodeId = el.getAttribute('data-node-id')
        if (nodeId && !localKnown[nodeId]) {
          localKnown[nodeId] = measureBorderBox(el)
          changed = true
        }
      })
      if (changed) editor.setNodeMeasures({ ...localKnown })
    }

    observer = new ResizeObserver(handleResize)
    observeNodes()

    mutationObserver = new MutationObserver(() => {
      if (observer) {
        observer.disconnect()
        observeNodes()
      }
    })
    mutationObserver.observe(container, { childList: true, subtree: true })

    // Cleanup: disconnect observers, clear timer, and null out references so
    // no stale callback can fire against the old editor or stale maps.
    onCleanup(() => {
      if (debounceTimer) {
        clearTimeout(debounceTimer)
        debounceTimer = null
      }
      if (observer) {
        observer.disconnect()
        observer = null
      }
      if (mutationObserver) {
        mutationObserver.disconnect()
        mutationObserver = null
      }
    })
  })

  // Final safety net if the component unmounts before the effect re-runs.
  onUnmounted(() => {
    if (debounceTimer) clearTimeout(debounceTimer)
    if (observer) observer.disconnect()
    if (mutationObserver) mutationObserver.disconnect()
  })
}
