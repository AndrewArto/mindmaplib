// OutlineView: the hierarchical outline panel.
//
// Single subscription to MindmapEditor via useEditor. Builds flat visible list
// via depth-first traversal respecting collapsed flags + ephemeral expansion set.
// Supports search/filter, keyboard navigation (roving tabindex), drag-and-drop
// reparenting, collapse/expand, auto-expand ancestors on selection.

import {
  defineComponent,
  ref,
  computed,
  watch,
  watchEffect,
  type PropType,
} from 'vue'
import {
  getNode,
  getChildren,
  getPath,
  createToggleCollapsedOp,
  buildTransaction,
} from '@mindmaplib/core'
import type { MindmapDoc, MindmapEditor, MindmapNode } from '@mindmaplib/core'
import { useEditor } from './composables/useEditor.js'
import { textExcerpt, fullPlainText } from './content.js'

// --- Tree traversal helpers ---

function buildVisibleList(
  doc: MindmapDoc,
  ephemeralExpand: Set<string>,
): string[] {
  const result: string[] = []
  const walk = (nodeId: string) => {
    result.push(nodeId)
    const node = getNode(doc, nodeId)
    if (!node) return
    const effectivelyExpanded = !node.collapsed || ephemeralExpand.has(nodeId)
    if (!effectivelyExpanded) return
    for (const childId of node.childOrder) walk(childId)
  }
  if (doc.rootId) walk(doc.rootId)
  return result
}

function buildFilteredList(doc: MindmapDoc, query: string): string[] {
  const q = query.toLowerCase()
  const matching = new Set<string>()

  const walk = (nodeId: string): boolean => {
    const node = getNode(doc, nodeId)
    if (!node) return false
    const text = fullPlainText(node.content).toLowerCase()
    const isMatch = q === '' || text.includes(q)
    let descendantMatch = false
    for (const childId of node.childOrder) {
      if (walk(childId)) descendantMatch = true
    }
    if (isMatch || descendantMatch) {
      matching.add(nodeId)
      return true
    }
    return false
  }
  if (doc.rootId) walk(doc.rootId)

  const result: string[] = []
  const walkResult = (nodeId: string) => {
    if (!matching.has(nodeId)) return
    result.push(nodeId)
    const node = getNode(doc, nodeId)
    if (!node) return
    for (const childId of node.childOrder) walkResult(childId)
  }
  if (doc.rootId) walkResult(doc.rootId)
  return result
}

async function resolveConfirm(
  fn: ((node: MindmapNode) => Promise<boolean> | boolean) | undefined,
  node: MindmapNode,
): Promise<boolean> {
  if (!fn) return false
  return await fn(node)
}

function isDescendant(
  doc: MindmapDoc,
  ancestorId: string,
  nodeId: string,
): boolean {
  let current: string | null = nodeId
  while (current !== null) {
    if (current === ancestorId) return true
    const node = getNode(doc, current)
    if (!node) return false
    current = node.parentId
  }
  return false
}

function getPrevSibling(doc: MindmapDoc, nodeId: string): string | null {
  const node = getNode(doc, nodeId)
  if (!node || !node.parentId) return null
  const siblings = getChildren(doc, node.parentId)
  const idx = siblings.findIndex((s) => s.id === nodeId)
  return idx > 0 ? siblings[idx - 1]!.id : null
}

function navigateVisible(
  visibleIds: string[],
  currentId: string,
  direction: 'next' | 'prev',
): string | null {
  const idx = visibleIds.indexOf(currentId)
  if (idx === -1) return visibleIds[0] ?? null
  const nextIdx = direction === 'next' ? idx + 1 : idx - 1
  if (nextIdx < 0 || nextIdx >= visibleIds.length) return null
  return visibleIds[nextIdx] ?? null
}

function ensureVisible(doc: MindmapDoc, nodeId: string): Set<string> {
  const next = new Set<string>()
  let parentId = getNode(doc, nodeId)?.parentId ?? null
  while (parentId !== null) {
    const parent = getNode(doc, parentId)
    if (!parent) break
    if (parent.collapsed) next.add(parentId)
    parentId = parent.parentId
  }
  return next
}

function getPosInSet(doc: MindmapDoc, nodeId: string): number {
  const node = getNode(doc, nodeId)
  if (!node || !node.parentId) return 1
  const siblings = getChildren(doc, node.parentId)
  return siblings.findIndex((s) => s.id === nodeId) + 1
}

function getSetSize(doc: MindmapDoc, nodeId: string): number {
  const node = getNode(doc, nodeId)
  if (!node || !node.parentId) return 1
  return getChildren(doc, node.parentId).length
}

export const OutlineView = defineComponent({
  name: 'MmlOutlineView',
  props: {
    editor: { type: Object as PropType<MindmapEditor>, required: true },
    selectedId: {
      type: [String, null] as unknown as PropType<string | null>,
      default: null,
    },
    showToolbar: { type: Boolean, default: false },
    searchable: { type: Boolean, default: false },
    selectToCenter: { type: Boolean, default: false },
    confirmDelete: {
      type: Function as PropType<
        ((node: MindmapNode) => Promise<boolean> | boolean) | undefined
      >,
      default: undefined,
    },
    onNodeDoubleClick: {
      type: Function as PropType<
        ((nodeId: string, event: MouseEvent) => void) | undefined
      >,
      default: undefined,
    },
    className: { type: String, default: '' },
  },
  setup(props) {
    const state = useEditor(() => props.editor)

    const focusedItemId = ref<string | null>(null)
    const focusedItemIdRef = ref<string | null>(null)
    const searchQuery = ref('')
    const ephemeralExpand = ref<Set<string>>(new Set())
    const dropTargetId = ref<string | null>(null)
    const dropZone = ref<'before' | 'after' | 'inside' | null>(null)
    const treeRef = ref<HTMLElement | null>(null)
    const draggedIdRef = ref<string | null>(null)

    const searchActive = computed(() => searchQuery.value.length > 0)

    // Keep focusedItemIdRef in sync for handlers
    focusedItemIdRef.value = focusedItemId.value
    watch(focusedItemId, (v) => {
      focusedItemIdRef.value = v
    })

    // Auto-expand ancestors when selection changes. Recompute ONLY when
    // selectedId changes (and initialize once) — NOT on every doc mutation,
    // so an explicit user collapse of an ancestor stays collapsed even though
    // the doc updates. Clears appropriately for null selection.
    const recomputeEphemeral = (selectedId: string | null) => {
      if (selectedId) {
        ephemeralExpand.value = ensureVisible(state.value.doc, selectedId)
      } else {
        ephemeralExpand.value = new Set()
      }
    }
    // Initialize once
    recomputeEphemeral(props.selectedId)
    watch(
      () => props.selectedId,
      (selectedId) => {
        recomputeEphemeral(selectedId)
      },
    )

    const visibleIds = computed(() => {
      const doc = state.value.doc
      if (searchActive.value) {
        return buildFilteredList(doc, searchQuery.value)
      }
      return buildVisibleList(doc, ephemeralExpand.value)
    })

    const filteredVisibleIds = computed(() => {
      if (!searchActive.value) return new Set<string>()
      return new Set(buildFilteredList(state.value.doc, searchQuery.value))
    })

    // Roving DOM focus
    watchEffect(() => {
      const fid = focusedItemId.value
      if (!fid) return
      const tree = treeRef.value
      const active = document.activeElement
      if (
        active &&
        active !== document.body &&
        active !== tree &&
        !tree?.contains(active)
      ) {
        return
      }
      if (
        active instanceof HTMLElement &&
        active.closest(
          'button, input, textarea, select, a, [contenteditable="true"]',
        )
      ) {
        return
      }
      const items = tree?.querySelectorAll<HTMLElement>(
        '[data-outline-node-id]',
      )
      const el = Array.from(items ?? []).find(
        (item) => item.dataset.outlineNodeId === fid,
      )
      if (!el) return
      el.focus({ preventScroll: true })
      el.scrollIntoView?.({ block: 'nearest' })
    })

    // Clear stale focus if the focused item is no longer visible
    watchEffect(() => {
      const fid = focusedItemId.value
      const vids = visibleIds.value
      if (!fid || vids.includes(fid)) return
      const fallback =
        props.selectedId && vids.includes(props.selectedId)
          ? props.selectedId
          : (vids[0] ?? null)
      focusedItemId.value = fallback
    })

    const focusCanvas = () => {
      treeRef.value
        ?.closest('.mml-container')
        ?.querySelector<HTMLElement>('.mml-canvas')
        ?.focus()
    }

    // --- Keyboard navigation ---
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (
        target.isContentEditable ||
        target.closest('button, input, textarea, select, a, [contenteditable]')
      ) {
        return
      }
      const currentId = focusedItemId.value ?? visibleIds.value[0] ?? null
      if (!currentId) return

      const doc = state.value.doc
      const node = getNode(doc, currentId)
      if (!node) return
      const vids = visibleIds.value

      switch (e.key) {
        case 'ArrowDown': {
          const next = navigateVisible(vids, currentId, 'next')
          if (next) focusedItemId.value = next
          e.preventDefault()
          break
        }
        case 'ArrowUp': {
          const prev = navigateVisible(vids, currentId, 'prev')
          if (prev) focusedItemId.value = prev
          e.preventDefault()
          break
        }
        case 'ArrowRight': {
          if (!searchActive.value) {
            const hasChildren = node.childOrder.length > 0
            const isExpanded =
              !node.collapsed || ephemeralExpand.value.has(node.id)
            if (hasChildren && !isExpanded) {
              props.editor.toggleCollapsed(node.id)
            } else if (hasChildren && isExpanded) {
              const firstChild = node.childOrder[0]
              if (firstChild) focusedItemId.value = firstChild
            }
          } else {
            const next = navigateVisible(vids, currentId, 'next')
            if (next) focusedItemId.value = next
          }
          e.preventDefault()
          break
        }
        case 'ArrowLeft': {
          if (!searchActive.value) {
            const hasChildren = node.childOrder.length > 0
            const isExpanded =
              !node.collapsed || ephemeralExpand.value.has(node.id)
            if (hasChildren && isExpanded) {
              props.editor.toggleCollapsed(node.id)
            } else if (node.parentId) {
              focusedItemId.value = node.parentId
            }
          } else {
            const prev = navigateVisible(vids, currentId, 'prev')
            if (prev) focusedItemId.value = prev
          }
          e.preventDefault()
          break
        }
        case 'Home': {
          if (vids.length > 0) focusedItemId.value = vids[0]!
          e.preventDefault()
          break
        }
        case 'End': {
          if (vids.length > 0) focusedItemId.value = vids[vids.length - 1]!
          e.preventDefault()
          break
        }
        case 'Enter': {
          props.editor.select(node.id)
          focusCanvas()
          e.preventDefault()
          break
        }
        case ' ': {
          props.editor.select(node.id)
          e.preventDefault()
          break
        }
        case 'Delete':
        case 'Backspace': {
          if (node.parentId !== null) {
            const doDelete = () => {
              const currentNode = props.editor.getDoc().nodes[node.id]
              if (!currentNode || currentNode.parentId === null) return
              if (focusedItemIdRef.value === node.id) {
                focusedItemId.value = currentNode.parentId
              }
              props.editor.deleteNode(node.id)
            }
            if (node.childOrder.length > 0) {
              const confirmPromise = props.confirmDelete
                ? resolveConfirm(props.confirmDelete, node)
                : Promise.resolve(
                    typeof window !== 'undefined' &&
                      window.confirm(`Delete "${node.id}" and its subtree?`),
                  )
              void confirmPromise.then((confirmed) => {
                if (confirmed) doDelete()
              })
            } else {
              doDelete()
            }
          }
          e.preventDefault()
          break
        }
        case 'F2': {
          props.editor.select(node.id)
          props.editor.startEditing(node.id)
          e.preventDefault()
          break
        }
        case 'Escape': {
          props.editor.select(null)
          e.preventDefault()
          break
        }
      }
    }

    // --- Handlers ---
    const handleToggle = (nodeId: string) => {
      const doc = state.value.doc
      const node = getNode(doc, nodeId)
      if (!node || node.childOrder.length === 0) return
      if (ephemeralExpand.value.has(nodeId)) {
        if (node.collapsed) props.editor.toggleCollapsed(nodeId)
        const next = new Set(ephemeralExpand.value)
        next.delete(nodeId)
        ephemeralExpand.value = next
      } else {
        props.editor.toggleCollapsed(nodeId)
      }
    }

    const getDropZoneFor = (
      clientY: number,
      targetEl: HTMLElement,
      targetId: string,
    ): 'before' | 'after' | 'inside' | null => {
      if (!draggedIdRef.value || draggedIdRef.value === targetId) return null
      const doc = state.value.doc
      const target = getNode(doc, targetId)
      if (!target) return null
      if (isDescendant(doc, draggedIdRef.value, targetId)) return null
      const isRoot = target.parentId === null
      const rect = targetEl.getBoundingClientRect()
      const y = clientY - rect.top
      const h = rect.height
      const raw = y < h * 0.25 ? 'before' : y > h * 0.75 ? 'after' : 'inside'
      if (isRoot && raw !== 'inside') return null
      return raw
    }

    const handleDragStart = (e: DragEvent, nodeId: string) => {
      const doc = state.value.doc
      const node = getNode(doc, nodeId)
      if (!node || node.parentId === null) {
        e.dataTransfer?.setData('text/plain', '')
        return
      }
      draggedIdRef.value = nodeId
      e.dataTransfer?.setData('text/plain', nodeId)
    }

    const handleDragOver = (e: DragEvent, nodeId: string) => {
      const targetEl = e.currentTarget as HTMLElement
      const zone = getDropZoneFor(e.clientY, targetEl, nodeId)
      if (zone === null) return
      e.preventDefault()
      dropTargetId.value = nodeId
      dropZone.value = zone
    }

    const handleDragLeave = () => {
      dropTargetId.value = null
      dropZone.value = null
    }

    const handleDrop = (e: DragEvent, nodeId: string) => {
      e.preventDefault()
      const draggedIdStr =
        e.dataTransfer?.getData('text/plain') || draggedIdRef.value
      if (!draggedIdStr || draggedIdStr === nodeId) {
        draggedIdRef.value = null
        dropTargetId.value = null
        dropZone.value = null
        return
      }
      const effectiveZone = dropZone.value
      if (effectiveZone === null) {
        draggedIdRef.value = null
        dropTargetId.value = null
        dropZone.value = null
        return
      }

      const doc = state.value.doc
      const target = getNode(doc, nodeId)
      if (!target) return

      if (effectiveZone === 'inside') {
        props.editor.moveNode(draggedIdStr, nodeId, null)
      } else {
        const parentId = target.parentId
        if (!parentId) return
        const insertAfter =
          effectiveZone === 'before' ? getPrevSibling(doc, nodeId) : nodeId
        props.editor.moveNode(draggedIdStr, parentId, insertAfter)
      }
      draggedIdRef.value = null
      dropTargetId.value = null
      dropZone.value = null
    }

    const handleCollapseAll = () => {
      const d = props.editor.getDoc()
      const ops = Object.values(d.nodes)
        .filter((n) => !n.collapsed && n.childOrder.length > 0)
        .map((n) => createToggleCollapsedOp(n.id))
      if (ops.length > 0) props.editor.apply(buildTransaction(d, ops))
      ephemeralExpand.value = new Set()
    }

    const handleExpandAll = () => {
      const d = props.editor.getDoc()
      const ops = Object.values(d.nodes)
        .filter((n) => n.collapsed)
        .map((n) => createToggleCollapsedOp(n.id))
      if (ops.length > 0) props.editor.apply(buildTransaction(d, ops))
    }

    const handleSelect = (nodeId: string) => {
      props.editor.select(nodeId)
    }

    const handleEdit = (nodeId: string, event?: MouseEvent) => {
      props.editor.select(nodeId)
      if (event) {
        props.onNodeDoubleClick?.(nodeId, event)
        if (event.defaultPrevented) return
      }
      props.editor.startEditing(nodeId)
    }

    const handleFocusItem = (nodeId: string) => {
      focusedItemId.value = nodeId || null
    }

    const handleFocus = (event: FocusEvent) => {
      if (event.target !== event.currentTarget) return
      if (!focusedItemId.value && visibleIds.value.length > 0) {
        focusedItemId.value = props.selectedId ?? visibleIds.value[0]!
      }
    }

    const handleToggleClick = (e: MouseEvent, nodeId: string) => {
      e.stopPropagation()
      if (!searchActive.value) handleToggle(nodeId)
    }

    const handleEditDblClick = (e: MouseEvent, nodeId: string) => {
      handleEdit(nodeId, e)
    }

    return () => {
      const s = state.value
      const doc = s.doc
      const vids = visibleIds.value
      const fvids = filteredVisibleIds.value

      return (
        <div class={`mml-outline ${props.className ?? ''}`}>
          {(props.showToolbar || props.searchable) && (
            <div class="mml-outline-toolbar">
              {props.searchable && (
                <input
                  class="mml-outline-search"
                  type="text"
                  placeholder="Search..."
                  value={searchQuery.value}
                  onInput={(e: Event) => {
                    searchQuery.value = (e.target as HTMLInputElement).value
                  }}
                />
              )}
              {props.showToolbar && !searchActive.value && (
                <>
                  <button
                    class="mml-outline-collapse-all"
                    onClick={handleCollapseAll}
                  >
                    Collapse all
                  </button>
                  <button
                    class="mml-outline-expand-all"
                    onClick={handleExpandAll}
                  >
                    Expand all
                  </button>
                </>
              )}
            </div>
          )}
          <div
            ref={treeRef}
            class="mml-outline-tree"
            role="tree"
            aria-label="Mindmap outline"
            aria-multiselectable="true"
            tabindex={focusedItemId.value ? -1 : 0}
            onKeydown={handleKeyDown}
            onFocus={handleFocus}
          >
            {vids.map((id) => {
              const node = getNode(doc, id)
              if (!node) return null
              const path = getPath(doc, id)
              const depth = path.length - 1
              const isRoot = node.parentId === null
              const hasChildren = node.childOrder.length > 0
              const isExpanded = searchActive.value
                ? hasChildren && node.childOrder.some((cid) => fvids.has(cid))
                : hasChildren &&
                  (!node.collapsed || ephemeralExpand.value.has(node.id))
              const excerpt = textExcerpt(node.content)
              const childCount = node.childOrder.length
              const text = searchActive.value
                ? fullPlainText(node.content).toLowerCase()
                : ''
              const isMatch =
                searchActive.value &&
                text.includes(searchQuery.value.toLowerCase())
              const isSelected = s.selectedNodeIds.includes(id)
              const isFocused = id === focusedItemId.value

              const classNames = [
                'mml-outline-item',
                isSelected ? 'mml-outline-item--selected' : '',
                isFocused ? 'mml-outline-item--focused' : '',
                dropTargetId.value === id && dropZone.value === 'before'
                  ? 'mml-outline-drop--before'
                  : '',
                dropTargetId.value === id && dropZone.value === 'after'
                  ? 'mml-outline-drop--after'
                  : '',
                dropTargetId.value === id && dropZone.value === 'inside'
                  ? 'mml-outline-drop--inside'
                  : '',
              ]
                .filter(Boolean)
                .join(' ')

              return (
                <div
                  key={id}
                  role="treeitem"
                  class={classNames}
                  aria-level={depth + 1}
                  aria-posinset={getPosInSet(doc, id)}
                  aria-setsize={getSetSize(doc, id)}
                  aria-expanded={hasChildren ? isExpanded : undefined}
                  aria-selected={isSelected}
                  data-outline-node-id={node.id}
                  tabindex={isFocused ? 0 : -1}
                  onFocus={() => handleFocusItem(node.id)}
                  style={
                    { '--mml-level': String(depth + 1) } as Record<
                      string,
                      string
                    >
                  }
                  draggable={!isRoot && !searchActive.value}
                  onDragstart={(e: DragEvent) => handleDragStart(e, id)}
                  onDragover={(e: DragEvent) => handleDragOver(e, id)}
                  onDragleave={handleDragLeave}
                  onDrop={(e: DragEvent) => handleDrop(e, id)}
                  onClick={() => handleSelect(id)}
                >
                  <div class="mml-outline-row">
                    {hasChildren && (
                      <button
                        class="mml-outline-toggle"
                        onClick={(e: MouseEvent) => handleToggleClick(e, id)}
                        aria-label={isExpanded ? 'Collapse' : 'Expand'}
                      >
                        {isExpanded ? '\u25BC' : '\u25B6'}
                      </button>
                    )}
                    <span
                      class={`mml-outline-excerpt ${excerpt === '(empty)' ? 'mml-outline-excerpt--empty' : ''} ${isMatch ? 'mml-outline-search-match' : ''}`}
                      onDblclick={(e: MouseEvent) => handleEditDblClick(e, id)}
                    >
                      {excerpt}
                    </span>
                    {hasChildren && childCount > 0 && (
                      <span class="mml-outline-badge">{childCount}</span>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )
    }
  },
})
