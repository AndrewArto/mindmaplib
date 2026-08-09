# @mindmaplib/vue

The Vue 3 adapter for [mindmaplib](https://github.com/AndrewArto/mindmaplib): an embeddable rich-text mind map and outline editor for web applications.

It provides the production UI layer on top of `@mindmaplib/core`: canvas rendering, synchronized outline, rich-text nodes, pan and zoom, keyboard navigation, marquee selection, group dragging, and drag-and-drop reparenting.

## Install

```bash
pnpm add @mindmaplib/core @mindmaplib/vue
```

Vue 3.5 or newer is required as a peer dependency.

## Quick start

```vue
<script setup lang="ts">
import { createDoc, MindmapEditor } from '@mindmaplib/core'
import { Mindmap } from '@mindmaplib/vue'
import '@mindmaplib/vue/styles.css'

const editor = new MindmapEditor(createDoc('My Map'))
</script>

<template>
  <Mindmap :editor="editor" />
</template>
```

Keep the `MindmapEditor` instance stable. Create it once in the component setup
rather than recreating it for each render.

## Events

The `Mindmap` component emits Vue events instead of accepting callback props:

- `change(transaction, doc)` — fired once per document-version change.
- `selection-change(nodeId)` — fired when the selected node ID changes.
- `ready(editor)` — fired once when the editor is mounted and bound.
- `node-double-click(nodeId, event)` — fired on node double-click. Call
  `event.preventDefault()` to prevent entering edit mode.

```vue
<template>
  <Mindmap
    :editor="editor"
    @change="onChange"
    @selection-change="onSelectionChange"
    @ready="onReady"
    @node-double-click="onNodeDoubleClick"
  />
</template>
```

## Persistence

The adapter does not impose a backend. Implement the `MindmapStore` interface
from `@mindmaplib/core` and pass it when creating the editor.

```ts
const editor = new MindmapEditor(doc, { store: myStore })
```

The host application owns authentication, persistence, and product-specific controls.

## Custom composition

For advanced integrations, the package also exports `CanvasView`, `OutlineView`,
`NodeView`, `EdgeView`, composables (`useEditor`, `useKeyboard`,
`useNodeMeasures`), renderer types, and text utilities from its public entry
point.

## License

MIT
