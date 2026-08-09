import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { shallowRef } from 'vue'
import { createDoc, MindmapEditor } from '@mindmaplib/core'
import type { NodeContent } from '@mindmaplib/core'
import { CanvasView } from '../src/CanvasView.js'
import { DEFAULT_TIPTAP_EXTENSIONS } from '../src/tiptapExtensions.js'

// Behavior-oriented lifecycle tests for CanvasView:
// - undo/redo scoped to the last-interacted canvas
// - runtime editor prop replacement (keyboard + measurement pipelines)
// - active drag preview cancellation on unmount and on editor swap

function para(text: string): NodeContent {
  return {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [{ type: 'text', text }],
      },
    ],
  }
}

function makeEditor(label: string): MindmapEditor {
  const editor = new MindmapEditor(createDoc(label))
  editor.setLayout('free-float')
  const root = editor.getDoc().rootId
  editor.commitPosition(root, { x: 100, y: 100 })
  const child = editor.addChild(root, { content: para(`${label} child`) })
  editor.commitPosition(child, { x: 300, y: 100 })
  const child2 = editor.addChild(root, { content: para(`${label} child 2`) })
  editor.commitPosition(child2, { x: 500, y: 100 })
  return editor
}

function mountCanvas(editor: MindmapEditor, props?: Record<string, unknown>) {
  const exitEditMode = shallowRef<(() => void) | null>(null)
  const wrapper = mount(CanvasView, {
    attachTo: document.body,
    props: {
      editor,
      showGrid: false,
      gridType: 'none' as const,
      tiptapExtensions: DEFAULT_TIPTAP_EXTENSIONS,
      exitEditMode,
      ...props,
    },
  })
  return { wrapper, exitEditMode }
}

function dispatchMouse(
  el: Element | Document,
  type: string,
  init: Partial<MouseEventInit> = {},
): MouseEvent {
  const evt = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: 0,
    clientY: 0,
    ...init,
  })
  el.dispatchEvent(evt)
  return evt
}

function setDimensions(
  wrapper: { find: (s: string) => { element: HTMLElement } },
  w = 1024,
  h = 768,
): void {
  const el = wrapper.find('.mml-canvas').element as HTMLElement
  Object.defineProperty(el, 'clientWidth', { configurable: true, value: w })
  Object.defineProperty(el, 'clientHeight', { configurable: true, value: h })
}

describe('CanvasView lifecycle', () => {
  it('global undo/redo is scoped to the last-interacted canvas', async () => {
    const editor1 = makeEditor('Alpha')
    const editor2 = makeEditor('Beta')

    // Give both editors undoable history
    editor1.addChild(editor1.getDoc().rootId)
    editor2.addChild(editor2.getDoc().rootId)
    expect(editor1.canUndo()).toBe(true)
    expect(editor2.canUndo()).toBe(true)

    const { wrapper: w1 } = mountCanvas(editor1)
    const { wrapper: w2 } = mountCanvas(editor2)
    await w1.vm.$nextTick()
    await w2.vm.$nextTick()

    // Interact with canvas 1 by clicking a non-focusable node via mousedown.
    // This exercises the capture-phase active-canvas tracker on the canvas
    // root element — NOT canvas1.focus().
    const nodeEl1 = w1.find('[data-node-id]').element
    dispatchMouse(nodeEl1, 'mousedown', {
      button: 0,
      clientX: 300,
      clientY: 100,
    })
    dispatchMouse(document, 'mouseup', {
      button: 0,
      clientX: 300,
      clientY: 100,
    })

    const v1Before = editor1.getDoc().version
    const v2Before = editor2.getDoc().version

    // Dispatch Cmd+Z at the document level (as an OS-level shortcut would)
    document.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'z',
        metaKey: true,
        bubbles: true,
        cancelable: true,
      }),
    )

    // The last-interacted editor should have undone
    expect(editor1.getDoc().version).not.toBe(v1Before)

    // The other mounted editor must be completely untouched.
    expect(editor2.getDoc().version).toBe(v2Before)

    w1.unmount()
    w2.unmount()
  })

  it('keyboard interaction after editor prop replacement targets the new editor', async () => {
    const editor1 = makeEditor('Old')
    const editor2 = makeEditor('New')

    const { wrapper } = mountCanvas(editor1)
    await wrapper.vm.$nextTick()

    editor1.select(editor1.getDoc().rootId)
    await wrapper.vm.$nextTick()

    await wrapper.setProps({ editor: editor2 })
    await wrapper.vm.$nextTick()

    editor2.select(editor2.getDoc().rootId)
    await wrapper.vm.$nextTick()

    const e1Root = editor1.getDoc().rootId
    const e2Root = editor2.getDoc().rootId
    const e1Before = editor1.getDoc().nodes[e1Root]!.childOrder.length
    const e2Before = editor2.getDoc().nodes[e2Root]!.childOrder.length

    const canvasEl = wrapper.find('.mml-canvas').element
    canvasEl.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Tab',
        bubbles: true,
        cancelable: true,
      }),
    )
    await wrapper.vm.$nextTick()

    expect(editor2.getDoc().nodes[e2Root]!.childOrder.length).toBe(e2Before + 1)
    expect(editor1.getDoc().nodes[e1Root]!.childOrder.length).toBe(e1Before)

    wrapper.unmount()
  })

  it('measurement pipeline after editor prop replacement reports to the new editor', async () => {
    const editor1 = makeEditor('Old')
    const editor2 = makeEditor('New')

    const spy1 = vi.spyOn(editor1, 'setNodeMeasures')
    const spy2 = vi.spyOn(editor2, 'setNodeMeasures')

    const { wrapper } = mountCanvas(editor1)
    setDimensions(wrapper)
    await wrapper.vm.$nextTick()

    spy1.mockClear()
    spy2.mockClear()

    await wrapper.setProps({ editor: editor2 })
    await wrapper.vm.$nextTick()
    await wrapper.vm.$nextTick()

    const newId = editor2.addChild(editor2.getDoc().rootId, {
      content: para('fresh node'),
    })
    editor2.commitPosition(newId, { x: 700, y: 100 })
    await wrapper.vm.$nextTick()
    await wrapper.vm.$nextTick()

    await new Promise((r) => setTimeout(r, 150))

    expect(spy2).toHaveBeenCalled()
    expect(spy1).not.toHaveBeenCalled()

    spy1.mockRestore()
    spy2.mockRestore()
    wrapper.unmount()
  })

  it('unmount during an active node drag restores positions with no version bump', async () => {
    const editor = makeEditor('Drag')
    const { wrapper } = mountCanvas(editor)
    await wrapper.vm.$nextTick()

    const rootId = editor.getDoc().rootId
    const childId = editor.getDoc().nodes[rootId]!.childOrder[0]!
    editor.select(childId)
    await wrapper.vm.$nextTick()

    const posBefore = { ...editor.getDoc().nodes[childId]!.position! }
    const versionBefore = editor.getDoc().version
    const canUndoBefore = editor.canUndo()

    const nodeEl = wrapper.find(`[data-node-id="${childId}"]`).element
    dispatchMouse(nodeEl, 'mousedown', {
      button: 0,
      clientX: 300,
      clientY: 100,
    })
    dispatchMouse(document, 'mousemove', {
      button: 0,
      clientX: 380,
      clientY: 160,
      buttons: 1,
    })

    const posDuring = editor.getDoc().nodes[childId]!.position!
    expect(posDuring.x).not.toBe(posBefore.x)

    wrapper.unmount()

    const posAfter = editor.getDoc().nodes[childId]!.position!
    expect(posAfter.x).toBe(posBefore.x)
    expect(posAfter.y).toBe(posBefore.y)
    expect(editor.getDoc().version).toBe(versionBefore)
    expect(editor.canUndo()).toBe(canUndoBefore)

    const vAfterUnmount = editor.getDoc().version
    dispatchMouse(document, 'mousemove', {
      button: 0,
      clientX: 999,
      clientY: 999,
      buttons: 1,
    })
    expect(editor.getDoc().version).toBe(vAfterUnmount)
  })

  it('editor prop swap during active drag cancels the preview and commits to neither editor', async () => {
    const editor1 = makeEditor('Drag1')
    const editor2 = makeEditor('Drag2')

    const { wrapper } = mountCanvas(editor1)
    await wrapper.vm.$nextTick()

    const rootId = editor1.getDoc().rootId
    const childId = editor1.getDoc().nodes[rootId]!.childOrder[0]!
    editor1.select(childId)
    await wrapper.vm.$nextTick()

    const posBefore = { ...editor1.getDoc().nodes[childId]!.position! }
    const e1VersionBefore = editor1.getDoc().version
    const e1CanUndoBefore = editor1.canUndo()
    const e2VersionBefore = editor2.getDoc().version

    // Begin a node drag and move past threshold to create a preview
    const nodeEl = wrapper.find(`[data-node-id="${childId}"]`).element
    dispatchMouse(nodeEl, 'mousedown', {
      button: 0,
      clientX: 300,
      clientY: 100,
    })
    dispatchMouse(document, 'mousemove', {
      button: 0,
      clientX: 380,
      clientY: 160,
      buttons: 1,
    })

    // Verify preview moved the node
    const posDuring = editor1.getDoc().nodes[childId]!.position!
    expect(posDuring.x).not.toBe(posBefore.x)

    // Swap the editor prop mid-drag
    await wrapper.setProps({ editor: editor2 })
    await wrapper.vm.$nextTick()

    // The old editor's positions must be restored (cancel, not commit)
    const posAfter = editor1.getDoc().nodes[childId]!.position!
    expect(posAfter.x).toBe(posBefore.x)
    expect(posAfter.y).toBe(posBefore.y)

    // Neither editor received a commit/version/undo mutation from the
    // unreleased drag.
    expect(editor1.getDoc().version).toBe(e1VersionBefore)
    expect(editor1.canUndo()).toBe(e1CanUndoBefore)
    expect(editor2.getDoc().version).toBe(e2VersionBefore)

    wrapper.unmount()
  })
})
