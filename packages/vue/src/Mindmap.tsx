// Mindmap: the root component — composes canvas + outline.
//
// Creates the editor binding, renders canvas and outline side by side,
// wires Vue emits, manages the exitEditMode ref bridge between the keyboard
// composable and NodeView's TipTap instance.

import {
  defineComponent,
  ref,
  computed,
  watch,
  onMounted,
  type PropType,
} from 'vue'
import type { Extensions } from '@tiptap/core'
import type { LayoutMode, MindmapEditor, MindmapNode } from '@mindmaplib/core'
import { CanvasView } from './CanvasView.js'
import { OutlineView } from './OutlineView.js'
import { useEditor } from './composables/useEditor.js'
import { DEFAULT_TIPTAP_EXTENSIONS } from './tiptapExtensions.js'
import type { CustomNodeRenderer, MindmapProps } from './types.js'
import { DEFAULT_OUTLINE_WIDTH } from './types.js'

export const Mindmap = defineComponent({
  name: 'MmlMindmap',
  props: {
    editor: { type: Object as PropType<MindmapEditor>, required: true },
    layoutMode: {
      type: String as () => LayoutMode,
      default: undefined,
    },
    selectToCenter: { type: Boolean, default: false },
    showOutline: { type: Boolean, default: true },
    outlineWidth: { type: Number, default: DEFAULT_OUTLINE_WIDTH },
    outlineShowToolbar: { type: Boolean, default: false },
    outlineSearchable: { type: Boolean, default: false },
    showGrid: { type: Boolean, default: true },
    gridType: {
      type: String as () => 'dots' | 'lines' | 'none',
      default: 'dots',
    },
    tiptapExtensions: {
      type: Object as PropType<Extensions>,
      default: undefined,
    },
    customNodeRenderer: {
      type: Function as PropType<CustomNodeRenderer | undefined>,
      default: undefined,
    },
    confirmDelete: {
      type: Function as PropType<
        ((node: MindmapNode) => Promise<boolean> | boolean) | undefined
      >,
      default: undefined,
    },
    className: { type: String, default: '' },
  },
  emits: {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    change: (_tx: unknown, _doc: unknown) => true,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    'selection-change': (_nodeId: string | null) => true,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    ready: (_editor: MindmapEditor) => true,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    'node-double-click': (_nodeId: string, _event: MouseEvent) => true,
  },
  setup(props, { emit }) {
    const exitEditMode = ref<(() => void) | null>(null)

    const extensions = computed<Extensions>(
      () => props.tiptapExtensions ?? DEFAULT_TIPTAP_EXTENSIONS,
    )

    const state = useEditor(() => props.editor)

    // Track last values for change/selection-change emits
    let lastSelectedId = state.value.selectedNodeId
    let lastVersion = state.value.doc.version

    // Route state changes synchronously so each committed transaction produces
    // exactly one change event (post flush would coalesce back-to-back commits).
    watch(
      state,
      (s) => {
        // selection-change
        if (s.selectedNodeId !== lastSelectedId) {
          lastSelectedId = s.selectedNodeId
          emit('selection-change', s.selectedNodeId)
        }

        // change: one per committed transaction
        if (s.doc.version !== lastVersion) {
          lastVersion = s.doc.version
          const tx = props.editor.getLastTransaction()
          if (tx) {
            emit('change', tx, s.doc)
          }
        }
      },
      { flush: 'sync', immediate: true },
    )

    // Root selection: ensure a valid selection only on initial binding and
    // when editor/document identity changes. Once mounted, an intentional
    // empty selection (editor.select(null) / Escape) must remain empty.
    const ensureRootSelection = () => {
      const current = props.editor.getState()
      const selectedId = current.selectedNodeId
      if (selectedId && Object.hasOwn(current.doc.nodes, selectedId)) return
      props.editor.select(current.doc.rootId)
    }
    // Run once on initial binding (immediate, before mount)
    ensureRootSelection()

    // Re-run only when the editor instance or document id changes
    watch([() => props.editor, () => state.value.doc.id], () => {
      ensureRootSelection()
    })

    // Emit ready once from the mounted lifecycle — never from a pre-mount
    // state watch.
    onMounted(() => {
      emit('ready', props.editor)

      // Set initial layout mode
      if (
        props.layoutMode &&
        props.editor.getState().layoutMode !== props.layoutMode
      ) {
        props.editor.setLayout(props.layoutMode)
      }
    })

    return () => {
      const containerClass = `mml-container ${props.className ?? ''}`
      const s = state.value

      return (
        <div
          class={containerClass}
          style={{ display: 'flex', width: '100%', height: '100%' }}
        >
          <div
            class="mml-canvas-wrapper"
            style={{ flex: 1, position: 'relative', overflow: 'hidden' }}
          >
            <CanvasView
              editor={props.editor}
              showGrid={props.showGrid}
              gridType={props.gridType}
              tiptapExtensions={extensions.value}
              customNodeRenderer={props.customNodeRenderer}
              confirmDelete={props.confirmDelete}
              selectToCenter={props.selectToCenter}
              exitEditMode={exitEditMode}
              onNodeDoubleClick={(nodeId: string, event: MouseEvent) => {
                emit('node-double-click', nodeId, event)
              }}
            />
          </div>
          {props.showOutline && (
            <div
              class="mml-outline-wrapper"
              style={{
                width: `${props.outlineWidth}px`,
                flexShrink: 0,
                overflow: 'auto',
                borderLeft: '1px solid var(--mml-border, #e0e0e0)',
              }}
            >
              <OutlineView
                editor={props.editor}
                selectedId={s.selectedNodeId}
                showToolbar={props.outlineShowToolbar}
                searchable={props.outlineSearchable}
                selectToCenter={props.selectToCenter}
                confirmDelete={props.confirmDelete}
                onNodeDoubleClick={(nodeId: string, event: MouseEvent) => {
                  emit('node-double-click', nodeId, event)
                }}
              />
            </div>
          )}
        </div>
      )
    }
  },
})

export type { MindmapProps }
