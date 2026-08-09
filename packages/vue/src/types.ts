// @mindmaplib/vue — adapter-specific types.
//
// These extend the core types with Vue-specific concerns: component props,
// keyboard handlers, custom renderer contracts, and viewport constants.

import type { VNodeChild } from 'vue'
import type {
  LayoutMode,
  MindmapDoc,
  MindmapEditor,
  MindmapNode,
  Transaction,
} from '@mindmaplib/core'
import type { Extensions } from '@tiptap/core'

// ---------------------------------------------------------------------------
// Viewport constants
// ---------------------------------------------------------------------------

export const MIN_ZOOM = 0.1
export const MAX_ZOOM = 4.0
export const ZOOM_WHEEL_FACTOR = 0.001
export const ZOOM_KEYBOARD_FACTOR = 1.2
export const DEFAULT_NODE_WIDTH = 120
export const DEFAULT_NODE_HEIGHT = 40
export const DEFAULT_OUTLINE_WIDTH = 280

// ---------------------------------------------------------------------------
// Component props / emits
// ---------------------------------------------------------------------------

export interface MindmapProps {
  editor: MindmapEditor

  // Layout
  layoutMode?: LayoutMode
  selectToCenter?: boolean

  // Outline
  showOutline?: boolean
  outlineWidth?: number
  outlineShowToolbar?: boolean
  outlineSearchable?: boolean

  // Canvas
  showGrid?: boolean
  gridType?: 'dots' | 'lines' | 'none'

  // Rich text
  tiptapExtensions?: Extensions
  customNodeRenderer?: CustomNodeRenderer

  // Interaction
  confirmDelete?: (node: MindmapNode) => Promise<boolean> | boolean

  // Styling
  className?: string
}

export interface MindmapEmits {
  change: [tx: Transaction, doc: MindmapDoc]
  'selection-change': [nodeId: string | null]
  ready: [editor: MindmapEditor]
  'node-double-click': [nodeId: string, event: MouseEvent]
}

export interface CanvasViewProps {
  editor: MindmapEditor
  showGrid: boolean
  gridType: 'dots' | 'lines' | 'none'
  tiptapExtensions: Extensions
  customNodeRenderer?: CustomNodeRenderer
  confirmDelete?: (node: MindmapNode) => Promise<boolean> | boolean
  selectToCenter?: boolean
  onNodeDoubleClick?: (nodeId: string, event: MouseEvent) => void
}

export interface NodeViewProps {
  node: MindmapNode
  editor: MindmapEditor
  isSelected: boolean
  isEditing: boolean
  tiptapExtensions: Extensions
  customNodeRenderer?: CustomNodeRenderer
  onNodeDoubleClick?: (nodeId: string, event: MouseEvent) => void
}

export interface EdgeViewProps {
  parentId: string
  childId: string
  parentPosition: { x: number; y: number }
  childPosition: { x: number; y: number }
  parentMeasure: { width: number; height: number } | null
  childMeasure: { width: number; height: number } | null
  layoutMode: LayoutMode
  isSelected: boolean
}

export interface OutlineViewProps {
  editor: MindmapEditor
  selectedId: string | null
  showToolbar?: boolean
  searchable?: boolean
  selectToCenter?: boolean
  confirmDelete?: (node: MindmapNode) => Promise<boolean> | boolean
  onNodeDoubleClick?: (nodeId: string, event: MouseEvent) => void
  className?: string
}

// ---------------------------------------------------------------------------
// Custom node renderer
// ---------------------------------------------------------------------------

export interface CustomNodeRendererProps {
  node: MindmapNode
  editor: MindmapEditor
  isEditing: boolean
  html: string
}

export type CustomNodeRenderer = (props: CustomNodeRendererProps) => VNodeChild

// ---------------------------------------------------------------------------
// Keyboard handlers
// ---------------------------------------------------------------------------

export interface KeyboardHandlers {
  onKeyDown: (e: KeyboardEvent) => void
}
