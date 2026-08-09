// NodeView: single node rendering — static HTML or TipTap editor.
//
// When not editing: renders pre-sanitized static HTML via generateHTML + DOMPurify.
// When editing: creates a single TipTap Editor instance (via @tiptap/vue-3 Editor)
// with content from node.content. Only the editing node ever creates an editor —
// idle nodes NEVER instantiate Tiptap, satisfying the one-active-instance contract.
// On exiting edit mode (Escape/click-away): reads TipTap JSON, converts to NodeContent,
// calls editor.updateContent(), then editor.stopEditing() — content persists BEFORE
// the editingNodeId clears to prevent losing unsaved edits. The Tiptap editor is
// destroyed on edit exit or component unmount.

import {
  defineComponent,
  ref,
  shallowRef,
  watch,
  nextTick,
  onBeforeUnmount,
  type PropType,
  type Ref,
} from 'vue'
import { Editor, EditorContent } from '@tiptap/vue-3'
import { generateHTML } from '@tiptap/core'
import type { Extensions } from '@tiptap/core'
import type { MindmapEditor, MindmapNode } from '@mindmaplib/core'
import { sanitizeMindmapHtml } from './sanitize.js'
import { toTipTapJSON, fromTipTapJSON } from './content.js'
import { DEFAULT_TIPTAP_EXTENSIONS } from './tiptapExtensions.js'
import type { CustomNodeRenderer } from './types.js'

/**
 * NodeView uses an `exitEditMode` ref object to bridge between the keyboard
 * handler (owned by CanvasView) and the Tiptap editor instance owned here.
 * When this node enters edit mode, it creates a Tiptap Editor, sets
 * `exitEditMode.value` to a persist function; when it exits, it persists,
 * destroys the editor, and clears the ref if still owned.
 */
export const NodeView = defineComponent({
  name: 'MmlNodeView',
  props: {
    node: {
      type: Object as PropType<MindmapNode>,
      required: true,
    },
    editor: {
      type: Object as PropType<MindmapEditor>,
      required: true,
    },
    isSelected: { type: Boolean, default: false },
    isEditing: { type: Boolean, default: false },
    tiptapExtensions: {
      type: Object as PropType<Extensions>,
      required: true,
    },
    customNodeRenderer: {
      type: Function as PropType<CustomNodeRenderer | undefined>,
      default: undefined,
    },
    exitEditMode: {
      type: Object as PropType<Ref<(() => void) | null>>,
      required: true,
    },
    onNodeDoubleClick: {
      type: Function as PropType<
        ((nodeId: string, event: MouseEvent) => void) | undefined
      >,
      default: undefined,
    },
  },
  setup(props) {
    const extensions = props.tiptapExtensions ?? DEFAULT_TIPTAP_EXTENSIONS

    // Static HTML computation
    const html = ref('')

    const updateHtml = () => {
      if (props.isEditing) {
        html.value = ''
        return
      }
      const generated = generateHTML(
        props.node.content as unknown as Record<string, unknown>,
        extensions,
      )
      html.value = sanitizeMindmapHtml(generated)
    }
    updateHtml()
    watch(() => [props.node, props.isEditing], updateHtml, { deep: false })

    // --- Tiptap editing lifecycle ---
    // The Tiptap Editor is created ONLY when this node becomes the editing
    // target. It is destroyed when editing ends or the component unmounts.
    // This guarantees at most one Tiptap editor exists for the entire canvas.
    const tiptapEditor = shallowRef<Editor | null>(null)
    const editingWrapperRef = ref<HTMLElement | null>(null)
    const persisted = ref(false)

    const persist = (): void => {
      if (persisted.value) return
      persisted.value = true
      const ed = tiptapEditor.value
      if (!ed) return
      const json = ed.getJSON()
      const content = fromTipTapJSON(json)
      props.editor.updateContent(props.node.id, content)
      if (props.editor.getState().editingNodeId === props.node.id) {
        props.editor.stopEditing()
      }
    }

    const destroyEditor = (): void => {
      const ed = tiptapEditor.value
      if (ed) {
        ed.destroy()
        tiptapEditor.value = null
      }
    }

    // Create/destroy the Tiptap editor based on isEditing
    watch(
      () => props.isEditing,
      (editing) => {
        if (editing) {
          // Create the editor only now — idle nodes never create one
          persisted.value = false
          const ed = new Editor({
            extensions: extensions,
            content: toTipTapJSON(props.node.content),
            editable: true,
          })
          tiptapEditor.value = ed
          props.exitEditMode.value = persist
          // Attach the capture-phase keydown listener on next tick (after
          // the editing wrapper element is rendered).
          nextTick(() => {
            editingWrapperRef.value?.addEventListener(
              'keydown',
              handleEditingKeyDown,
              true,
            )
          })
          ed.commands.focus('end')
        } else {
          // Exiting edit mode: if we still own an editor, persist and destroy
          if (tiptapEditor.value) {
            editingWrapperRef.value?.removeEventListener(
              'keydown',
              handleEditingKeyDown,
              true,
            )
            persist()
            destroyEditor()
          }
          if (props.exitEditMode.value === persist) {
            props.exitEditMode.value = null
          }
        }
      },
      { immediate: true },
    )

    onBeforeUnmount(() => {
      if (tiptapEditor.value) {
        editingWrapperRef.value?.removeEventListener(
          'keydown',
          handleEditingKeyDown,
          true,
        )
        persist()
        destroyEditor()
      }
      if (props.exitEditMode.value === persist) {
        props.exitEditMode.value = null
      }
    })

    // Handle Enter/Escape in the CAPTURE phase so we intercept the key BEFORE
    // ProseMirror's own keydown listener on .ProseMirror processes it. This
    // persists the exact pre-key Tiptap JSON instead of a post-split/hard-break
    // document. The composition guard below prevents intercepting Enter during
    // IME. The listener is attached via the editing wrapper ref because Vue's
    // JSX type definitions do not include capture-phase event props.
    const handleEditingKeyDown = (e: KeyboardEvent): void => {
      const nativeEvent = e as KeyboardEvent & { isComposing?: boolean }
      if (e.key !== 'Enter' && e.key !== 'Escape') return
      if (e.key === 'Enter' && nativeEvent.isComposing) return

      e.preventDefault()
      e.stopPropagation()
      persist()
      props.editor.select(props.node.id)
      const target = e.currentTarget as HTMLElement | null
      const canvas = target?.closest('.mml-canvas') as HTMLElement | null
      canvas?.focus()
      window.setTimeout(() => {
        if (props.editor.getState().editingNodeId === null) canvas?.focus()
      }, 0)
    }

    const handleMouseDown = (e: MouseEvent): void => {
      if (e.button !== 0) return
      // Cmd/Ctrl+left-click: additive/toggle selection. Do NOT start a drag
      // for the modifier-click itself. Preserve normal click + group-drag.
      if (e.metaKey || e.ctrlKey) {
        e.preventDefault()
        e.stopPropagation()
        const selection = props.editor.getState().selectedNodeIds
        if (selection.includes(props.node.id)) {
          // Toggle off: remove this node, keep a valid primary selection
          const next = selection.filter((id) => id !== props.node.id)
          props.editor.setSelection(next, next.length > 0 ? next[0] : undefined)
        } else {
          // Add this node to the current selection
          props.editor.setSelection(
            [...selection, props.node.id],
            props.node.id,
          )
        }
        return
      }
      if (!props.isEditing) e.preventDefault()
      const selection = props.editor.getState().selectedNodeIds
      if (selection.includes(props.node.id)) {
        props.editor.setSelection(selection, props.node.id)
      } else {
        props.editor.select(props.node.id)
      }
    }

    const handleDoubleClick = (e: MouseEvent): void => {
      e.stopPropagation()
      props.onNodeDoubleClick?.(props.node.id, e)
      if (!e.defaultPrevented) {
        props.editor.select(props.node.id)
        props.editor.startEditing(props.node.id)
      }
    }

    return () => {
      const className = [
        'mml-node',
        props.isSelected ? 'mml-node--selected' : '',
        props.isEditing ? 'mml-node--editing' : '',
      ]
        .filter(Boolean)
        .join(' ')

      let content
      if (props.isEditing && tiptapEditor.value) {
        content = (
          <div
            ref={editingWrapperRef}
            class="mml-node-content mml-node-content--editing"
          >
            <EditorContent editor={tiptapEditor.value} />
          </div>
        )
      } else if (props.customNodeRenderer) {
        content = props.customNodeRenderer({
          node: props.node,
          editor: props.editor,
          isEditing: props.isEditing,
          html: html.value,
        })
      } else {
        content = <div class="mml-node-content" innerHTML={html.value} />
      }

      return (
        <div
          class={className}
          data-node-id={props.node.id}
          style={{
            position: 'absolute',
            left: `${props.node.position?.x ?? 0}px`,
            top: `${props.node.position?.y ?? 0}px`,
          }}
          onMousedown={handleMouseDown}
          onDblclick={handleDoubleClick}
        >
          {content}
        </div>
      )
    }
  },
})
