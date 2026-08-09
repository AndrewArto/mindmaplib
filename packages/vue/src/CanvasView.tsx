// CanvasView: the interactive mindmap canvas.
//
// Renders the transformed viewport containing the grid, SVG edge layer, and
// HTML node layer. Handles wheel zoom (cursor-centered), background pan,
// Shift-drag marquee selection, node drag with atomic group commit, and
// keyboard navigation via the useKeyboard composable.

import {
  defineComponent,
  ref,
  computed,
  watch,
  watchEffect,
  onMounted,
  onBeforeUnmount,
  type PropType,
  type Ref,
} from 'vue'
import { useEditor } from './composables/useEditor.js'
import { useKeyboard } from './composables/useKeyboard.js'
import { useNodeMeasures } from './composables/useNodeMeasures.js'
import { EdgeView } from './EdgeView.js'
import { NodeView } from './NodeView.js'
import { BackgroundGrid } from './BackgroundGrid.js'
import type { CanvasViewProps, CustomNodeRenderer } from './types.js'
import { MIN_ZOOM, MAX_ZOOM, ZOOM_WHEEL_FACTOR } from './types.js'
import type {
  MindmapEditor,
  MindmapNode,
  PositionUpdate,
} from '@mindmaplib/core'

// Module-level marker for the currently active canvas element. When multiple
// CanvasView instances are mounted, only the canvas the user last interacted
// with or focused responds to the document-level Cmd/Ctrl+Z/Y shortcut.
let activeCanvasEl: HTMLElement | null = null

type Viewport = { x: number; y: number; zoom: number }

const CULL_MARGIN = 200
const INTERACTION_THRESHOLD = 4
const GRID_W = 10000
const GRID_H = 10000

type MarqueeRect = { left: number; top: number; width: number; height: number }

type DragState = {
  startClientX: number
  startClientY: number
  zoom: number
  startPositions: PositionUpdate[]
  finalPositions: PositionUpdate[] | null
  previewId: number | null
  activated: boolean
  // The editor that owns this preview. Captured at drag start so unmount or
  // an editor prop swap during the interaction cancels against the correct
  // editor rather than a newly swapped one.
  editor: MindmapEditor
}

type PanState = {
  startX: number
  startY: number
  vpX: number
  vpY: number
}

type MarqueeCandidate = {
  nodeId: string
  left: number
  top: number
  right: number
  bottom: number
}

type MarqueeState = {
  startLocalX: number
  startLocalY: number
  viewport: Viewport
  candidates: MarqueeCandidate[]
  hitIds: string[]
  activated: boolean
}

function isNodeVisible(
  nodePos: { x: number; y: number } | null,
  viewport: Viewport,
  containerW: number,
  containerH: number,
): boolean {
  const pos = nodePos ?? { x: 0, y: 0 }
  const screenX = pos.x * viewport.zoom + viewport.x
  const screenY = pos.y * viewport.zoom + viewport.y
  return (
    screenX > -CULL_MARGIN &&
    screenX < containerW + CULL_MARGIN &&
    screenY > -CULL_MARGIN &&
    screenY < containerH + CULL_MARGIN
  )
}

function clampZoom(z: number): number {
  return Math.min(Math.max(z, MIN_ZOOM), MAX_ZOOM)
}

export const CanvasView = defineComponent({
  name: 'MmlCanvasView',
  props: {
    editor: { type: Object as PropType<MindmapEditor>, required: true },
    showGrid: { type: Boolean, default: true },
    gridType: {
      type: String as () => 'dots' | 'lines' | 'none',
      default: 'dots',
    },
    tiptapExtensions: {
      type: Object as PropType<CanvasViewProps['tiptapExtensions']>,
      required: true,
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
    selectToCenter: { type: Boolean, default: false },
    onNodeDoubleClick: {
      type: Function as PropType<
        ((nodeId: string, event: MouseEvent) => void) | undefined
      >,
      default: undefined,
    },
    exitEditMode: {
      type: Object as PropType<Ref<(() => void) | null>>,
      required: true,
    },
  },
  setup(props) {
    const containerRef = ref<HTMLElement | null>(null)
    const panState = ref<PanState | null>(null)
    const dragState = ref<DragState | null>(null)
    const marqueeState = ref<MarqueeState | null>(null)
    const marqueeRect = ref<MarqueeRect | null>(null)
    const marqueeHitIds = ref<string[]>([])

    const suppressViewportAdjustment = ref(false)
    let viewportSuppressionTimer: ReturnType<typeof setTimeout> | null = null

    const state = useEditor(() => props.editor)
    const viewportRef = ref<Viewport>(state.value.viewport)
    const docRef = ref(state.value.doc)
    const editingNodeIdRef = ref(state.value.editingNodeId)
    // Keep latest viewport/doc/editing in refs for stable handlers
    const updateRefs = () => {
      viewportRef.value = state.value.viewport
      docRef.value = state.value.doc
      editingNodeIdRef.value = state.value.editingNodeId
    }
    watch(state, updateRefs, { deep: false, flush: 'sync' })
    updateRefs()

    const getFitToScreenSize = ():
      { width: number; height: number } | undefined => {
      const container = containerRef.value
      if (!container) return undefined
      const rect = container.getBoundingClientRect()
      const width = container.clientWidth || rect.width
      const height = container.clientHeight || rect.height
      if (width <= 0 || height <= 0) return undefined
      return { width, height }
    }

    const keyboard = useKeyboard(
      () => props.editor,
      props.exitEditMode,
      props.confirmDelete,
      getFitToScreenSize,
    )

    useNodeMeasures(() => props.editor, containerRef)

    // --- Global undo/redo listener ---
    // The undo/redo keydown listener is registered on the document (it must
    // fire even when the canvas itself is not focused), but it only acts when
    // this canvas is the active one. The pointer/mouse/focus listeners that
    // mark this canvas active are bound to the canvas root element — not the
    // document — so each canvas only tracks interactions within its own DOM.
    const markActive = () => {
      activeCanvasEl = containerRef.value
    }
    const handleGlobalUndo = (e: KeyboardEvent) => {
      const isMod = e.metaKey || e.ctrlKey
      if (!isMod) return
      const key = e.key.toLowerCase()
      const isUndo = key === 'z' && !e.shiftKey
      const isRedo = (key === 'z' && e.shiftKey) || key === 'y'
      if (!isUndo && !isRedo) return
      if (editingNodeIdRef.value !== null) return
      // Only the active/interacted canvas responds.
      if (containerRef.value !== activeCanvasEl) return

      const active = document.activeElement as HTMLElement | null
      if (active) {
        const tag = active.tagName
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
        if (active.isContentEditable) return
      }

      if (isUndo) {
        props.editor.undo()
      } else {
        props.editor.redo()
      }
      e.preventDefault()
    }

    onMounted(() => {
      document.addEventListener('keydown', handleGlobalUndo)
      // Track the active canvas via capture-phase listeners on the canvas root
      // element (not document) so clicking a non-focusable node also makes this
      // canvas the undo target, and so each canvas only tracks its own
      // interactions. We use focusin (bubbles) rather than focus (does not) so
      // any focus transfer into the canvas subtree is detected.
      const el = containerRef.value
      if (el) {
        el.addEventListener('pointerdown', markActive, true)
        el.addEventListener('mousedown', markActive, true)
        el.addEventListener('focusin', markActive, true)
      }
      if (props.editor.getState().editingNodeId === null) {
        containerRef.value?.focus()
      }
    })
    onBeforeUnmount(() => {
      document.removeEventListener('keydown', handleGlobalUndo)
      const el = containerRef.value
      if (el) {
        el.removeEventListener('pointerdown', markActive, true)
        el.removeEventListener('mousedown', markActive, true)
        el.removeEventListener('focusin', markActive, true)
      }
      if (activeCanvasEl === containerRef.value) {
        activeCanvasEl = null
      }
    })

    const doSuppressViewportAdjustment = () => {
      suppressViewportAdjustment.value = true
      if (viewportSuppressionTimer !== null) {
        clearTimeout(viewportSuppressionTimer)
      }
      viewportSuppressionTimer = setTimeout(() => {
        suppressViewportAdjustment.value = false
        viewportSuppressionTimer = null
      }, 0)
    }

    // --- Interaction cleanup ---
    const removeGlobalListeners = () => {
      document.removeEventListener('mousemove', handleDragMove)
      document.removeEventListener('mouseup', handleDragEnd)
    }

    const cancelInteraction = () => {
      const drag = dragState.value
      try {
        if (drag?.previewId !== null && drag?.previewId !== undefined) {
          drag.editor.cancelPositionPreview(drag.previewId)
        }
      } finally {
        marqueeState.value = null
        dragState.value = null
        panState.value = null
        marqueeRect.value = null
        marqueeHitIds.value = []
        removeGlobalListeners()
      }
    }

    window.addEventListener('blur', cancelInteraction)
    onBeforeUnmount(() => {
      window.removeEventListener('blur', cancelInteraction)
      removeGlobalListeners()
      const drag = dragState.value
      // Unmount during an active drag preview cancels (restores positions)
      // rather than committing — per spec, blur/unmount cancels an uncommitted
      // preview with no version/undo entry. Cancel against the editor that
      // owns the preview (captured at drag start) so an editor prop swap during
      // the interaction does not cancel against the wrong editor.
      try {
        if (drag?.previewId !== null && drag?.previewId !== undefined) {
          drag.editor.cancelPositionPreview(drag.previewId)
        }
      } catch {
        // ignore — preview may already be gone
      } finally {
        if (viewportSuppressionTimer !== null) {
          clearTimeout(viewportSuppressionTimer)
        }
        panState.value = null
        dragState.value = null
        marqueeState.value = null
      }
    })

    // --- Drag/pan/marquee move handler ---
    function handleDragMove(e: MouseEvent): void {
      const container = containerRef.value
      if (!container) return
      if (e.isTrusted && (e.buttons & 1) === 0) {
        handleDragEnd(e)
        return
      }

      if (marqueeState.value) {
        const interaction = marqueeState.value
        const rect = container.getBoundingClientRect()
        const rawLocalX = e.clientX - rect.left
        const rawLocalY = e.clientY - rect.top
        const currentLocalX =
          rect.width > 0
            ? Math.min(Math.max(rawLocalX, 0), rect.width)
            : rawLocalX
        const currentLocalY =
          rect.height > 0
            ? Math.min(Math.max(rawLocalY, 0), rect.height)
            : rawLocalY
        const dx = currentLocalX - interaction.startLocalX
        const dy = currentLocalY - interaction.startLocalY
        if (
          !interaction.activated &&
          Math.hypot(dx, dy) < INTERACTION_THRESHOLD
        ) {
          return
        }
        interaction.activated = true
        const left = Math.min(interaction.startLocalX, currentLocalX)
        const top = Math.min(interaction.startLocalY, currentLocalY)
        const right = Math.max(interaction.startLocalX, currentLocalX)
        const bottom = Math.max(interaction.startLocalY, currentLocalY)
        marqueeRect.value = {
          left,
          top,
          width: right - left,
          height: bottom - top,
        }

        const vp = interaction.viewport
        const docLeft = (left - vp.x) / vp.zoom
        const docTop = (top - vp.y) / vp.zoom
        const docRight = (right - vp.x) / vp.zoom
        const docBottom = (bottom - vp.y) / vp.zoom
        interaction.hitIds = interaction.candidates
          .filter(
            (candidate) =>
              candidate.left <= docRight &&
              candidate.right >= docLeft &&
              candidate.top <= docBottom &&
              candidate.bottom >= docTop,
          )
          .map((candidate) => candidate.nodeId)
        marqueeHitIds.value = [...interaction.hitIds]
        return
      }

      if (dragState.value) {
        const interaction = dragState.value
        const dx = e.clientX - interaction.startClientX
        const dy = e.clientY - interaction.startClientY
        if (
          !interaction.activated &&
          Math.hypot(dx, dy) < INTERACTION_THRESHOLD
        ) {
          return
        }
        interaction.activated = true
        const docDx = dx / interaction.zoom
        const docDy = dy / interaction.zoom
        const updates = interaction.startPositions.map(
          ({ nodeId, position }) => ({
            nodeId,
            position: { x: position.x + docDx, y: position.y + docDy },
          }),
        )
        try {
          interaction.previewId = interaction.editor.setPositionsDirect(
            updates,
            interaction.previewId ?? undefined,
          )
          interaction.finalPositions = updates
        } catch {
          handleDragEnd(e)
        }
        return
      }

      if (panState.value) {
        const vp = viewportRef.value
        const ps = panState.value
        props.editor.setViewport({
          ...vp,
          x: ps.vpX + (e.clientX - ps.startX),
          y: ps.vpY + (e.clientY - ps.startY),
        })
      }
    }

    function handleDragEnd(event?: MouseEvent): void {
      if (event && event.button !== 0) return
      const drag = dragState.value
      const marquee = marqueeState.value
      try {
        if (marquee?.activated) {
          doSuppressViewportAdjustment()
          props.editor.setSelection(marquee.hitIds)
        }
        if (drag?.activated && drag.finalPositions) {
          doSuppressViewportAdjustment()
          drag.editor.commitPositions(
            drag.finalPositions,
            drag.previewId ?? undefined,
          )
        }
      } catch {
        if (drag?.previewId !== null && drag?.previewId !== undefined) {
          drag.editor.cancelPositionPreview(drag.previewId)
        }
      } finally {
        marqueeState.value = null
        dragState.value = null
        panState.value = null
        marqueeRect.value = null
        marqueeHitIds.value = []
        removeGlobalListeners()
      }
    }

    const handleMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return
      const target = e.target as HTMLElement
      const nodeEl = target.closest('[data-node-id]')
      const vp = viewportRef.value
      const currentDoc = docRef.value

      if (nodeEl) {
        const clickedId = nodeEl.getAttribute('data-node-id')
        if (clickedId && clickedId === editingNodeIdRef.value) return
      }

      if (editingNodeIdRef.value) {
        const exitFn = props.exitEditMode.value
        if (exitFn) exitFn()
        if (props.editor.getState().editingNodeId !== null)
          props.editor.stopEditing()
      }

      e.preventDefault()
      containerRef.value?.focus()

      if (nodeEl) {
        const nodeId = nodeEl.getAttribute('data-node-id')
        const node = nodeId ? currentDoc.nodes[nodeId] : undefined
        if (nodeId && node) {
          const currentSelection = props.editor.getState().selectedNodeIds
          const nodeIds = currentSelection.includes(nodeId)
            ? currentSelection
            : [nodeId]
          const startPositions = nodeIds.flatMap((selectedId) => {
            const selectedNode = currentDoc.nodes[selectedId]
            if (!selectedNode) return []
            const position = selectedNode.position ?? { x: 0, y: 0 }
            return [{ nodeId: selectedId, position: { ...position } }]
          })
          dragState.value = {
            startClientX: e.clientX,
            startClientY: e.clientY,
            zoom: vp.zoom,
            startPositions,
            finalPositions: null,
            previewId: null,
            activated: false,
            editor: props.editor,
          }
          document.addEventListener('mousemove', handleDragMove)
          document.addEventListener('mouseup', handleDragEnd)
          return
        }
      }

      if (!nodeEl && e.shiftKey) {
        const container = containerRef.value
        if (!container) return
        const rect = container.getBoundingClientRect()
        const candidates: MarqueeCandidate[] = []
        const measures = props.editor.getNodeMeasures()
        const walk = (nodeId: string): void => {
          const node = currentDoc.nodes[nodeId]
          if (!node) return
          const position = node.position ?? { x: 0, y: 0 }
          const measure = measures[nodeId] ?? { width: 120, height: 40 }
          candidates.push({
            nodeId,
            left: position.x,
            top: position.y,
            right: position.x + measure.width,
            bottom: position.y + measure.height,
          })
          if (node.collapsed) return
          for (const childId of node.childOrder) walk(childId)
        }
        walk(currentDoc.rootId)
        marqueeState.value = {
          startLocalX: e.clientX - rect.left,
          startLocalY: e.clientY - rect.top,
          viewport: { ...vp },
          candidates,
          hitIds: [],
          activated: false,
        }
        document.addEventListener('mousemove', handleDragMove)
        document.addEventListener('mouseup', handleDragEnd)
        return
      }

      if (!nodeEl) {
        panState.value = {
          startX: e.clientX,
          startY: e.clientY,
          vpX: vp.x,
          vpY: vp.y,
        }
        document.addEventListener('mousemove', handleDragMove)
        document.addEventListener('mouseup', handleDragEnd)
      }
    }

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault()
      const container = containerRef.value
      if (!container) return
      const rect = container.getBoundingClientRect()
      const mouseX = e.clientX - rect.left
      const mouseY = e.clientY - rect.top
      const vp = state.value.viewport
      const factor = e.deltaY * ZOOM_WHEEL_FACTOR
      const newZoom = clampZoom(vp.zoom * (1 - factor))
      const docX = (mouseX - vp.x) / vp.zoom
      const docY = (mouseY - vp.y) / vp.zoom
      props.editor.setViewport({
        x: mouseX - docX * newZoom,
        y: mouseY - docY * newZoom,
        zoom: newZoom,
      })
    }

    // --- Cancel active interactions on editor prop replacement ---
    // When the editor prop is swapped mid-interaction (e.g. via setProps),
    // the preview was created on the old editor. Cancel it against the old
    // editor so positions are restored, rather than committing later into the
    // now-hidden old editor or leaking a stale preview.
    watch(
      () => props.editor,
      (newEditor, oldEditor) => {
        if (oldEditor === newEditor) return
        if (dragState.value || marqueeState.value || panState.value) {
          cancelInteraction()
        }
      },
    )

    // --- Computed: edges, visible nodes, selected set ---
    const edges = computed(() => {
      const doc = state.value.doc
      const result: Array<{
        parentId: string
        childId: string
        parentPos: { x: number; y: number }
        childPos: { x: number; y: number }
      }> = []
      const walk = (nodeId: string) => {
        const node = doc.nodes[nodeId]
        if (!node || node.collapsed) return
        for (const childId of node.childOrder) {
          const child = doc.nodes[childId]
          if (!child || !child.position || !node.position) continue
          result.push({
            parentId: nodeId,
            childId,
            parentPos: node.position,
            childPos: child.position,
          })
          walk(childId)
        }
      }
      if (doc.rootId && doc.nodes[doc.rootId]) walk(doc.rootId)
      return result
    })

    const renderedSelectedIdSet = computed(() => {
      if (marqueeRect.value) return new Set(marqueeHitIds.value)
      return new Set(state.value.selectedNodeIds)
    })

    const cullingExemptIdSet = computed(() => {
      if (marqueeRect.value) return new Set(marqueeHitIds.value)
      if (dragState.value) {
        return new Set(
          dragState.value.startPositions.map(({ nodeId }) => nodeId),
        )
      }
      const sel = state.value.selectedNodeId
      return new Set(sel ? [sel] : [])
    })

    const visibleNodes = computed(() => {
      const doc = state.value.doc
      const viewport = state.value.viewport
      const editingNodeId = state.value.editingNodeId
      const exempt = cullingExemptIdSet.value
      const containerW = containerRef.value?.clientWidth ?? 800
      const containerH = containerRef.value?.clientHeight ?? 600
      return Object.values(doc.nodes).filter((node) => {
        let parentId = node.parentId
        while (parentId !== null) {
          const parent = doc.nodes[parentId]
          if (!parent) break
          if (parent.collapsed) return false
          parentId = parent.parentId
        }
        if (node.id === editingNodeId || exempt.has(node.id)) {
          return true
        }
        return isNodeVisible(node.position, viewport, containerW, containerH)
      })
    })

    // --- Viewport adjustment effects ---
    // selectToCenter
    watchEffect(() => {
      if (
        suppressViewportAdjustment.value ||
        dragState.value ||
        marqueeState.value
      ) {
        return
      }
      if (!props.selectToCenter) return
      const selectedNodeId = state.value.selectedNodeId
      if (!selectedNodeId) return
      const doc = state.value.doc
      const viewport = state.value.viewport
      const node = doc.nodes[selectedNodeId]
      const position = node?.position
      if (!position) return
      const measures = props.editor.getNodeMeasures()
      const measure = measures[selectedNodeId]
      const width = measure?.width ?? 120
      const height = measure?.height ?? 40
      const containerW = containerRef.value?.clientWidth ?? 800
      const containerH = containerRef.value?.clientHeight ?? 600
      const nextViewport = {
        ...viewport,
        x: containerW / 2 - (position.x + width / 2) * viewport.zoom,
        y: containerH / 2 - (position.y + height / 2) * viewport.zoom,
      }
      if (
        Math.abs(nextViewport.x - viewport.x) > 0.5 ||
        Math.abs(nextViewport.y - viewport.y) > 0.5
      ) {
        props.editor.setViewport(nextViewport)
      }
    })

    // minimal reveal: pan the viewport minimally so the selected node is
    // visible after selection/navigation/measure changes. Deliberately read
    // the current viewport from viewportRef (a plain ref, not state) so user
    // pan/zoom is NOT pulled back just because the viewport moved.
    watch(
      [
        () => state.value.selectedNodeId,
        () => state.value.doc,
        () => containerRef.value?.clientWidth ?? 0,
        () => containerRef.value?.clientHeight ?? 0,
      ],
      () => {
        if (
          suppressViewportAdjustment.value ||
          dragState.value ||
          marqueeState.value
        ) {
          return
        }
        const selectedNodeId = state.value.selectedNodeId
        if (!selectedNodeId) return
        const containerW = containerRef.value?.clientWidth ?? 800
        const containerH = containerRef.value?.clientHeight ?? 600
        if (containerW < 50 || containerH < 50) return
        const doc = state.value.doc
        const node = doc.nodes[selectedNodeId]
        const position = node?.position
        if (!position) return
        // Read viewport from the plain ref — does NOT subscribe to viewport
        // changes, so user pan/zoom is preserved.
        const vp = viewportRef.value
        const measures = props.editor.getNodeMeasures()
        const measure = measures[selectedNodeId]
        const nodeW = (measure?.width ?? 120) * vp.zoom
        const nodeH = (measure?.height ?? 40) * vp.zoom
        const screenX = position.x * vp.zoom + vp.x
        const screenY = position.y * vp.zoom + vp.y
        const margin = 40
        const availableW = Math.max(containerW - margin * 2, 1)
        const availableH = Math.max(containerH - margin * 2, 1)
        let nextX = vp.x
        let nextY = vp.y

        if (nodeW > availableW) {
          nextX = containerW / 2 - (position.x + nodeW / vp.zoom / 2) * vp.zoom
        } else if (screenX < margin) {
          nextX = vp.x + (margin - screenX)
        } else if (screenX + nodeW > containerW - margin) {
          nextX = vp.x + (containerW - margin - (screenX + nodeW))
        }

        if (nodeH > availableH) {
          nextY = containerH / 2 - (position.y + nodeH / vp.zoom / 2) * vp.zoom
        } else if (screenY < margin) {
          nextY = vp.y + (margin - screenY)
        } else if (screenY + nodeH > containerH - margin) {
          nextY = vp.y + (containerH - margin - (screenY + nodeH))
        }

        if (Math.abs(nextX - vp.x) > 0.5 || Math.abs(nextY - vp.y) > 0.5) {
          props.editor.setViewport({ ...vp, x: nextX, y: nextY })
        }
      },
      { immediate: true, flush: 'post' },
    )

    return () => {
      const s = state.value
      const transform = `translate(${s.viewport.x}px, ${s.viewport.y}px) scale(${s.viewport.zoom})`
      const measures = props.editor.getNodeMeasures()
      const renderedSet = renderedSelectedIdSet.value

      return (
        <div
          ref={containerRef}
          class={`mml-canvas ${marqueeRect.value ? 'mml-canvas--marquee' : ''}`}
          role="application"
          aria-label="Mindmap canvas"
          tabindex={0}
          onKeydown={keyboard.onKeyDown}
          onMousedown={handleMouseDown}
          onWheel={handleWheel}
          onDblclick={(e: MouseEvent) => {
            e.stopPropagation()
          }}
        >
          {marqueeRect.value && (
            <div
              class="mml-selection-marquee"
              style={marqueeRect.value}
              aria-hidden="true"
            />
          )}
          <div
            class="mml-canvas-viewport mml-canvas-pan-target"
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              transform,
              transformOrigin: '0 0',
              width: `${GRID_W}px`,
              height: `${GRID_H}px`,
            }}
          >
            {props.showGrid && (
              <BackgroundGrid
                type={props.gridType}
                width={GRID_W}
                height={GRID_H}
              />
            )}

            {/* SVG edge layer */}
            <svg
              class="mml-edges-layer"
              width={GRID_W}
              height={GRID_H}
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                pointerEvents: 'none',
                overflow: 'visible',
              }}
            >
              {edges.value.map((edge) => (
                <EdgeView
                  key={`${edge.parentId}-${edge.childId}`}
                  parentId={edge.parentId}
                  childId={edge.childId}
                  parentPosition={edge.parentPos}
                  childPosition={edge.childPos}
                  parentMeasure={measures[edge.parentId] ?? null}
                  childMeasure={measures[edge.childId] ?? null}
                  layoutMode={s.layoutMode}
                  isSelected={
                    renderedSet.has(edge.childId) ||
                    renderedSet.has(edge.parentId)
                  }
                />
              ))}
            </svg>

            {/* HTML node layer */}
            <div
              class="mml-nodes-layer"
              style={{ position: 'absolute', left: 0, top: 0 }}
            >
              {visibleNodes.value.map((node) => (
                <NodeView
                  key={node.id}
                  node={node}
                  editor={props.editor}
                  isSelected={renderedSet.has(node.id)}
                  isEditing={node.id === s.editingNodeId}
                  tiptapExtensions={props.tiptapExtensions}
                  customNodeRenderer={props.customNodeRenderer}
                  exitEditMode={props.exitEditMode}
                  onNodeDoubleClick={props.onNodeDoubleClick}
                />
              ))}
            </div>
          </div>
        </div>
      )
    }
  },
})
