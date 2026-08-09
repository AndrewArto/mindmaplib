// useEditor: Vue binding to MindmapEditor state.
//
// Subscribes on mount, unsubscribes on unmount/scope disposal. Returns a
// reactive read-only shallowRef holding the current EditorState. Switching
// the editor argument unsubscribes from the old editor and binds to the new.
// Uses a manual shallowRef + watchEffect instead of Vue's reactivity because
// editor.getState() returns a new object each call, which would cause
// infinite loops with computed/trigger comparisons.

import { shallowRef, watchEffect, type ShallowRef } from 'vue'
import type { EditorState, MindmapEditor } from '@mindmaplib/core'

/**
 * Subscribe to a MindmapEditor instance and re-render on every state change.
 * Returns a shallowRef<EditorState> that stays in sync with the editor.
 */
export function useEditor(
  editor: MindmapEditor | (() => MindmapEditor),
): ShallowRef<EditorState> {
  const resolve = (): MindmapEditor =>
    typeof editor === 'function' ? editor() : editor

  const state = shallowRef<EditorState>(resolve().getState())

  watchEffect((onCleanup) => {
    const ed = resolve()
    // Sync state immediately in case the editor changed between renders
    state.value = ed.getState()
    const unsubscribe = ed.subscribe((newState) => {
      state.value = newState
    })
    onCleanup(unsubscribe)
  })

  return state
}
