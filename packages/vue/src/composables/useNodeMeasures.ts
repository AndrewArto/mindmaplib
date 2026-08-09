// useNodeMeasures: ResizeObserver-based node measurement pipeline.
//
// Observes rendered node DOM elements (identified by data-node-id attribute),
// reports measured sizes to the editor for layout computation. Debounced 50ms.

import { onUnmounted, watchEffect } from 'vue'
import type { Ref } from 'vue'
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
 * `containerRef` is a template ref to the container element. If the container
 * or ResizeObserver is unavailable (e.g. non-browser test environment), the
 * function is a safe no-op.
 */
export function useNodeMeasures(
  editor: MindmapEditor,
  containerRef: Ref<HTMLElement | null>,
): void {
  let observer: ResizeObserver | null = null
  let mutationObserver: MutationObserver | null = null
  let debounceTimer: ReturnType<typeof setTimeout> | null = null
  const pendingMeasures: NodeMeasures = {}
  const knownMeasures: NodeMeasures = {}

  const flushMeasures = (): void => {
    const measures = { ...pendingMeasures }
    for (const key of Object.keys(pendingMeasures)) {
      delete pendingMeasures[key]
    }
    Object.assign(knownMeasures, measures)
    editor.setNodeMeasures({ ...knownMeasures })
  }

  const debouncedFlush = (): void => {
    if (debounceTimer) clearTimeout(debounceTimer)
    debounceTimer = setTimeout(flushMeasures, DEBOUNCE_MS)
  }

  const observeNodes = (): void => {
    const container = containerRef.value
    if (!container || !observer) return
    let changed = false
    const nodeEls = container.querySelectorAll<HTMLElement>('[data-node-id]')
    nodeEls.forEach((el) => {
      observer!.observe(el)
      const nodeId = el.getAttribute('data-node-id')
      if (nodeId && !knownMeasures[nodeId]) {
        knownMeasures[nodeId] = measureBorderBox(el)
        changed = true
      }
    })
    if (changed) editor.setNodeMeasures({ ...knownMeasures })
  }

  const cleanup = (): void => {
    if (debounceTimer) clearTimeout(debounceTimer)
    if (observer) observer.disconnect()
    if (mutationObserver) mutationObserver.disconnect()
    observer = null
    mutationObserver = null
  }

  watchEffect((onCleanup) => {
    const container = containerRef.value
    if (!container) return

    // Guard: ResizeObserver may be unavailable in non-browser environments.
    if (typeof ResizeObserver === 'undefined') return

    const handleResize = (entries: ResizeObserverEntry[]): void => {
      for (const entry of entries) {
        const el = entry.target as HTMLElement
        const nodeId = el.getAttribute('data-node-id')
        if (!nodeId) continue
        pendingMeasures[nodeId] = measureBorderBox(
          el,
          entry.contentRect,
          entry.borderBoxSize,
        )
      }
      debouncedFlush()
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

    onCleanup(cleanup)
  })

  // Ensure cleanup even if the watchEffect didn't establish an observer
  onUnmounted(cleanup)
}
