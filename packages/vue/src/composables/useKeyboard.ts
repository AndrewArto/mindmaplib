// useKeyboard: keyboard navigation handler for the canvas.
//
// Implements the keymap from MML-B-0001. Suspended automatically when
// editingNodeId is set (TipTap handles keyboard during editing). Escape during
// editing calls the exit-edit callback to persist content before clearing the
// editing state. After the exit call, we verify editingNodeId is actually null —
// if the exit function was stale (persistedRef already true, or editing component
// not yet mounted), we call editor.stopEditing() as a fallback to unblock all
// keyboard shortcuts.

import { type MaybeRefOrGetter, type ShallowRef, toValue } from 'vue'
import type {
  LayoutMode,
  MindmapDoc,
  MindmapEditor,
  MindmapNode,
} from '@mindmaplib/core'
import {
  applyOp,
  buildTransaction,
  computeLayoutOps,
  createDeleteNodeOp,
} from '@mindmaplib/core'
import type { KeyboardHandlers } from '../types.js'

function isMod(e: KeyboardEvent): boolean {
  return e.metaKey || e.ctrlKey
}

async function resolveConfirm(
  fn: ((node: MindmapNode) => Promise<boolean> | boolean) | undefined,
  node: MindmapNode,
): Promise<boolean> {
  if (!fn) return true
  return await fn(node)
}

function relayoutIfAutoMode(editor: MindmapEditor, mode: LayoutMode): void {
  if (mode !== 'free-float') {
    editor.setLayout(mode)
  }
}

function buildVisibleNodeIds(doc: MindmapDoc): string[] {
  const result: string[] = []
  const walk = (nodeId: string): void => {
    const node = doc.nodes[nodeId]
    if (!node) return
    result.push(nodeId)
    if (node.collapsed) return
    for (const childId of node.childOrder) {
      walk(childId)
    }
  }
  walk(doc.rootId)
  return result
}

function navigateVisibleNode(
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

/**
 * Create keyboard handlers for the canvas. The returned object exposes an
 * `onKeyDown` function suitable for binding to a DOM keydown listener.
 *
 * Parameters:
 * - `editor`: the MindmapEditor instance.
 * - `exitEditMode`: a mutable ref-like object whose `.value` is a function that
 *   persists the current Tiptap content and exits edit mode, or null if no
 *   editor is active.
 * - `confirmDelete`: optional confirmation callback for subtree deletion.
 * - `getFitToScreenSize`: optional function returning the container dimensions
 *   for Cmd/Ctrl+0 fit-to-screen.
 */
export function useKeyboard(
  editorRef: MaybeRefOrGetter<MindmapEditor>,
  exitEditMode: ShallowRef<(() => void) | null>,
  confirmDelete?: (node: MindmapNode) => Promise<boolean> | boolean,
  getFitToScreenSize?: () => { width: number; height: number } | undefined,
): KeyboardHandlers {
  const onKeyDown = (e: KeyboardEvent): void => {
    const editor = toValue(editorRef)
    const state = editor.getState()

    // Suspended during text editing — TipTap handles keyboard.
    if (state.editingNodeId !== null) {
      if (e.key === 'Escape') {
        const fn = exitEditMode.value
        if (fn) fn()
        if (editor.getState().editingNodeId !== null) {
          editor.stopEditing()
        }
        e.preventDefault()
      }
      return
    }

    const selectedId = state.selectedNodeId
    const doc = state.doc

    // Zoom shortcuts
    if (isMod(e) && (e.key === '=' || e.key === '+')) {
      const vp = state.viewport
      editor.setViewport({ ...vp, zoom: Math.min(vp.zoom * 1.2, 4) })
      e.preventDefault()
      return
    }
    if (isMod(e) && e.key === '-') {
      const vp = state.viewport
      editor.setViewport({ ...vp, zoom: Math.max(vp.zoom / 1.2, 0.1) })
      e.preventDefault()
      return
    }
    if (isMod(e) && e.key === '0') {
      const size = getFitToScreenSize?.()
      editor.fitToScreen(size?.width, size?.height)
      e.preventDefault()
      return
    }

    if (!selectedId) return
    const selected = doc.nodes[selectedId]
    if (!selected) return

    switch (e.key) {
      case 'Tab': {
        if (e.shiftKey) {
          editor.promoteNode(selectedId)
          relayoutIfAutoMode(editor, state.layoutMode)
        } else {
          const newId = editor.addChild(selectedId)
          relayoutIfAutoMode(editor, state.layoutMode)
          editor.select(newId)
          editor.startEditing(newId)
        }
        e.preventDefault()
        break
      }
      case 'Enter': {
        if (selected.parentId === null) return
        const newId = editor.addSibling(selectedId)
        relayoutIfAutoMode(editor, state.layoutMode)
        editor.select(newId)
        editor.startEditing(newId)
        e.preventDefault()
        break
      }
      case 'ArrowUp': {
        const prev = navigateVisibleNode(
          buildVisibleNodeIds(doc),
          selectedId,
          'prev',
        )
        if (prev) editor.select(prev)
        e.preventDefault()
        break
      }
      case 'ArrowDown': {
        const next = navigateVisibleNode(
          buildVisibleNodeIds(doc),
          selectedId,
          'next',
        )
        if (next) editor.select(next)
        e.preventDefault()
        break
      }
      case 'ArrowLeft': {
        if (selected.parentId) editor.select(selected.parentId)
        e.preventDefault()
        break
      }
      case 'ArrowRight': {
        const children = selected.childOrder
        if (children.length === 0) return
        if (selected.collapsed) {
          editor.toggleCollapsed(selectedId)
        }
        editor.select(children[0]!)
        e.preventDefault()
        break
      }
      case 'Delete':
      case 'Backspace': {
        if (selected.parentId === null) return
        const parentId = selected.parentId
        const doDelete = () => {
          const currentState = editor.getState()
          const currentDoc = currentState.doc
          const currentLayoutMode = currentState.layoutMode
          if (!currentDoc.nodes[selectedId]) return
          if (currentLayoutMode === 'free-float') {
            editor.deleteNode(selectedId)
          } else {
            const deleteOp = createDeleteNodeOp(selectedId)
            const docAfterDelete = applyOp(currentDoc, deleteOp)
            const layoutOps = computeLayoutOps(
              docAfterDelete,
              currentLayoutMode,
              {
                nodeMeasures: editor.getNodeMeasures(),
              },
            )
            editor.apply(buildTransaction(currentDoc, [deleteOp, ...layoutOps]))
          }
          editor.select(parentId)
        }
        if (selected.childOrder.length > 0) {
          resolveConfirm(confirmDelete, selected).then((confirmed) => {
            if (confirmed) doDelete()
          })
        } else {
          doDelete()
        }
        e.preventDefault()
        break
      }
      case ' ':
      case 'F2': {
        editor.startEditing(selectedId)
        e.preventDefault()
        break
      }
      case 'Escape': {
        editor.select(null)
        e.preventDefault()
        break
      }
    }
  }

  return { onKeyDown }
}
