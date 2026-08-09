// @mindmaplib/vue — public API exports.

// Main component
export { Mindmap } from './Mindmap.js'

// Hooks (composables)
export { useEditor } from './composables/useEditor.js'
export { useKeyboard } from './composables/useKeyboard.js'
export { useNodeMeasures } from './composables/useNodeMeasures.js'

// Sub-components (for advanced composition)
export { CanvasView } from './CanvasView.js'
export { OutlineView } from './OutlineView.js'
export { NodeView } from './NodeView.js'
export { EdgeView } from './EdgeView.js'

// Utilities
export { sanitizeMindmapHtml } from './sanitize.js'
export { textExcerpt, fullPlainText } from './content.js'
export { DEFAULT_TIPTAP_EXTENSIONS as DEFAULT_EXTENSIONS } from './tiptapExtensions.js'

// Types
export type {
  MindmapProps,
  MindmapEmits,
  CanvasViewProps,
  NodeViewProps,
  EdgeViewProps,
  OutlineViewProps,
  CustomNodeRenderer,
  CustomNodeRendererProps,
  KeyboardHandlers,
} from './types.js'

// Constants
export {
  MIN_ZOOM,
  MAX_ZOOM,
  ZOOM_WHEEL_FACTOR,
  ZOOM_KEYBOARD_FACTOR,
  DEFAULT_NODE_WIDTH,
  DEFAULT_NODE_HEIGHT,
  DEFAULT_OUTLINE_WIDTH,
} from './types.js'
