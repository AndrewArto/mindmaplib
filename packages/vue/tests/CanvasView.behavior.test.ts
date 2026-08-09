import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { shallowRef } from 'vue'
import { createDoc, MindmapEditor } from '@mindmaplib/core'
import { CanvasView } from '../src/CanvasView.js'
import { DEFAULT_TIPTAP_EXTENSIONS } from '../src/tiptapExtensions.js'

describe('CanvasView behavior contracts', () => {
  function makeEditor() {
    const editor = new MindmapEditor(createDoc('Test'))
    editor.setLayout('free-float')
    const root = editor.getDoc().rootId
    editor.commitPosition(root, { x: 100, y: 100 })
    const child = editor.addChild(root, {
      content: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: 'Child' }],
          },
        ],
      },
    })
    editor.commitPosition(child, { x: 300, y: 100 })
    const child2 = editor.addChild(root, {
      content: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: 'Child 2' }],
          },
        ],
      },
    })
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

  function dispatchMouseEvent(
    el: Element,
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

  it('pans the viewport on background left-drag', async () => {
    const editor = makeEditor()
    const { wrapper } = mountCanvas(editor)
    await wrapper.vm.$nextTick()
    const canvasEl = wrapper.find('.mml-canvas').element
    const vpBefore = { ...editor.getState().viewport }

    dispatchMouseEvent(canvasEl, 'mousedown', {
      button: 0,
      clientX: 50,
      clientY: 50,
    })
    dispatchMouseEvent(document, 'mousemove', {
      button: 0,
      clientX: 80,
      clientY: 60,
      buttons: 1,
    })
    dispatchMouseEvent(document, 'mouseup', {
      button: 0,
      clientX: 80,
      clientY: 60,
    })

    const vpAfter = editor.getState().viewport
    expect(vpAfter.x).not.toBe(vpBefore.x)
    expect(vpAfter.y).not.toBe(vpBefore.y)
    wrapper.unmount()
  })

  it('does not claim right-button interactions', async () => {
    const editor = makeEditor()
    const { wrapper } = mountCanvas(editor)
    await wrapper.vm.$nextTick()
    const canvasEl = wrapper.find('.mml-canvas').element
    const vpBefore = { ...editor.getState().viewport }

    dispatchMouseEvent(canvasEl, 'mousedown', {
      button: 2,
      clientX: 50,
      clientY: 50,
    })
    dispatchMouseEvent(document, 'mousemove', {
      button: 2,
      clientX: 80,
      clientY: 60,
      buttons: 2,
    })
    dispatchMouseEvent(document, 'mouseup', {
      button: 2,
      clientX: 80,
      clientY: 60,
    })

    const vpAfter = editor.getState().viewport
    expect(vpAfter.x).toBe(vpBefore.x)
    expect(vpAfter.y).toBe(vpBefore.y)
    wrapper.unmount()
  })

  it('performs marquee selection on Shift+left-drag', async () => {
    const editor = makeEditor()
    const { wrapper } = mountCanvas(editor)
    await wrapper.vm.$nextTick()
    const canvasEl = wrapper.find('.mml-canvas').element

    dispatchMouseEvent(canvasEl, 'mousedown', {
      button: 0,
      shiftKey: true,
      clientX: 50,
      clientY: 50,
    })
    dispatchMouseEvent(document, 'mousemove', {
      button: 0,
      shiftKey: true,
      clientX: 400,
      clientY: 200,
      buttons: 1,
    })
    await wrapper.vm.$nextTick()
    expect(wrapper.find('.mml-selection-marquee').exists()).toBe(true)

    dispatchMouseEvent(document, 'mouseup', {
      button: 0,
      shiftKey: true,
      clientX: 400,
      clientY: 200,
    })
    await wrapper.vm.$nextTick()

    const sel = editor.getState().selectedNodeIds
    expect(sel.length).toBeGreaterThanOrEqual(1)
    wrapper.unmount()
  })

  it('drags a node group atomically and commits on mouseup as one undo step', async () => {
    const editor = makeEditor()
    const { wrapper } = mountCanvas(editor)
    await wrapper.vm.$nextTick()

    const rootId = editor.getDoc().rootId
    const childId = editor.getDoc().nodes[rootId].childOrder[0]!
    const child2Id = editor.getDoc().nodes[rootId].childOrder[1]!
    // Select TWO nodes so we exercise the group-drag path
    editor.setSelection([childId, child2Id], childId)
    await wrapper.vm.$nextTick()

    const posBefore1 = { ...editor.getDoc().nodes[childId]!.position! }
    const posBefore2 = { ...editor.getDoc().nodes[child2Id]!.position! }

    const nodeEl = wrapper.find(`[data-node-id="${childId}"]`).element
    dispatchMouseEvent(nodeEl, 'mousedown', {
      button: 0,
      clientX: 300,
      clientY: 100,
    })
    dispatchMouseEvent(document, 'mousemove', {
      button: 0,
      clientX: 350,
      clientY: 120,
      buttons: 1,
    })
    dispatchMouseEvent(document, 'mouseup', {
      button: 0,
      clientX: 350,
      clientY: 120,
    })

    // Both nodes should have moved by the same delta
    const nodeAfter1 = editor.getDoc().nodes[childId]
    const nodeAfter2 = editor.getDoc().nodes[child2Id]
    expect(nodeAfter1?.position?.x).not.toBe(posBefore1.x)
    expect(nodeAfter2?.position?.x).not.toBe(posBefore2.x)
    const dx = nodeAfter1!.position!.x - posBefore1.x
    const dy = nodeAfter1!.position!.y - posBefore1.y
    expect(nodeAfter2!.position!.x).toBe(posBefore2.x + dx)
    expect(nodeAfter2!.position!.y).toBe(posBefore2.y + dy)

    // One undo restores BOTH positions (atomic single transaction)
    expect(editor.canUndo()).toBe(true)
    editor.undo()
    const nodeUndone1 = editor.getDoc().nodes[childId]
    const nodeUndone2 = editor.getDoc().nodes[child2Id]
    expect(nodeUndone1?.position?.x).toBe(posBefore1.x)
    expect(nodeUndone1?.position?.y).toBe(posBefore1.y)
    expect(nodeUndone2?.position?.x).toBe(posBefore2.x)
    expect(nodeUndone2?.position?.y).toBe(posBefore2.y)
    wrapper.unmount()
  })

  it('modifier mousedown (metaKey) toggles selection without starting a drag', async () => {
    const editor = makeEditor()
    const { wrapper } = mountCanvas(editor)
    await wrapper.vm.$nextTick()

    // jsdom reports 0 for clientWidth/clientHeight, which would cull all
    // nodes. Give the canvas non-zero dimensions so the nodes render.
    const canvasEl = wrapper.find('.mml-canvas').element as HTMLElement
    Object.defineProperty(canvasEl, 'clientWidth', {
      configurable: true,
      value: 1024,
    })
    Object.defineProperty(canvasEl, 'clientHeight', {
      configurable: true,
      value: 768,
    })

    const rootId = editor.getDoc().rootId
    const childId = editor.getDoc().nodes[rootId].childOrder[0]!
    const child2Id = editor.getDoc().nodes[rootId].childOrder[1]!

    // Preselect child so we start with a non-empty selection
    editor.select(childId)
    await wrapper.vm.$nextTick()

    const posBefore1 = { ...editor.getDoc().nodes[childId]!.position! }
    const posBefore2 = { ...editor.getDoc().nodes[child2Id]!.position! }
    const versionBefore = editor.getDoc().version

    // Cmd/meta+click on child2 — should toggle-add child2 to selection
    const nodeEl = wrapper.find(`[data-node-id="${child2Id}"]`).element
    dispatchMouseEvent(nodeEl, 'mousedown', {
      button: 0,
      metaKey: true,
      clientX: 500,
      clientY: 100,
    })

    // Move well past the INTERACTION_THRESHOLD (4px) then release.
    // If NodeView failed to stopPropagation, CanvasView would start a drag
    // and commit a position transaction here.
    dispatchMouseEvent(document, 'mousemove', {
      button: 0,
      clientX: 600,
      clientY: 200,
      buttons: 1,
    })
    dispatchMouseEvent(document, 'mouseup', {
      button: 0,
      clientX: 600,
      clientY: 200,
    })

    // Selection toggled: both child and child2 are now selected, child2 primary
    const sel = editor.getState().selectedNodeIds
    expect(sel).toContain(childId)
    expect(sel).toContain(child2Id)
    expect(editor.getState().selectedNodeId).toBe(child2Id)

    // No position transaction was committed: version unchanged and both
    // nodes remain exactly where they started.
    expect(editor.getDoc().version).toBe(versionBefore)
    const posAfter1 = editor.getDoc().nodes[childId]!.position!
    const posAfter2 = editor.getDoc().nodes[child2Id]!.position!
    expect(posAfter1.x).toBe(posBefore1.x)
    expect(posAfter1.y).toBe(posBefore1.y)
    expect(posAfter2.x).toBe(posBefore2.x)
    expect(posAfter2.y).toBe(posBefore2.y)
    wrapper.unmount()
  })

  it('modifier mousedown (ctrlKey) toggles selection without starting a drag', async () => {
    const editor = makeEditor()
    const { wrapper } = mountCanvas(editor)
    await wrapper.vm.$nextTick()

    // jsdom reports 0 for clientWidth/clientHeight, which would cull all
    // nodes. Give the canvas non-zero dimensions so the nodes render.
    const canvasEl = wrapper.find('.mml-canvas').element as HTMLElement
    Object.defineProperty(canvasEl, 'clientWidth', {
      configurable: true,
      value: 1024,
    })
    Object.defineProperty(canvasEl, 'clientHeight', {
      configurable: true,
      value: 768,
    })

    const rootId = editor.getDoc().rootId
    const childId = editor.getDoc().nodes[rootId].childOrder[0]!
    const child2Id = editor.getDoc().nodes[rootId].childOrder[1]!

    // Preselect child so we start with a non-empty selection
    editor.select(childId)
    await wrapper.vm.$nextTick()

    const posBefore1 = { ...editor.getDoc().nodes[childId]!.position! }
    const posBefore2 = { ...editor.getDoc().nodes[child2Id]!.position! }
    const versionBefore = editor.getDoc().version

    // Ctrl+click on child2 — should toggle-add child2 to selection
    const nodeEl = wrapper.find(`[data-node-id="${child2Id}"]`).element
    dispatchMouseEvent(nodeEl, 'mousedown', {
      button: 0,
      ctrlKey: true,
      clientX: 500,
      clientY: 100,
    })

    // Move well past the INTERACTION_THRESHOLD (4px) then release.
    dispatchMouseEvent(document, 'mousemove', {
      button: 0,
      clientX: 600,
      clientY: 200,
      buttons: 1,
    })
    dispatchMouseEvent(document, 'mouseup', {
      button: 0,
      clientX: 600,
      clientY: 200,
    })

    // Selection toggled: both child and child2 are now selected, child2 primary
    const sel = editor.getState().selectedNodeIds
    expect(sel).toContain(childId)
    expect(sel).toContain(child2Id)
    expect(editor.getState().selectedNodeId).toBe(child2Id)

    // No position transaction was committed: version unchanged and both
    // nodes remain exactly where they started.
    expect(editor.getDoc().version).toBe(versionBefore)
    const posAfter1 = editor.getDoc().nodes[childId]!.position!
    const posAfter2 = editor.getDoc().nodes[child2Id]!.position!
    expect(posAfter1.x).toBe(posBefore1.x)
    expect(posAfter1.y).toBe(posBefore1.y)
    expect(posAfter2.x).toBe(posBefore2.x)
    expect(posAfter2.y).toBe(posBefore2.y)
    wrapper.unmount()
  })

  it('cancels an active drag preview on window blur', async () => {
    const editor = makeEditor()
    const { wrapper } = mountCanvas(editor)
    await wrapper.vm.$nextTick()

    const rootId = editor.getDoc().rootId
    const childId = editor.getDoc().nodes[rootId].childOrder[0]!
    editor.select(childId)
    await wrapper.vm.$nextTick()

    const nodeEl = wrapper.find(`[data-node-id="${childId}"]`).element
    const posBefore = { ...editor.getDoc().nodes[childId]!.position! }

    dispatchMouseEvent(nodeEl, 'mousedown', {
      button: 0,
      clientX: 300,
      clientY: 100,
    })
    // Move PAST the activation threshold to create an active preview
    dispatchMouseEvent(document, 'mousemove', {
      button: 0,
      clientX: 380,
      clientY: 160,
      buttons: 1,
    })

    // Assert preview movement actually occurred
    const posDuring = editor.getDoc().nodes[childId]!.position!
    expect(posDuring.x).not.toBe(posBefore.x)
    expect(posDuring.y).not.toBe(posBefore.y)

    // Blur should cancel the preview and restore original positions
    window.dispatchEvent(new Event('blur'))

    const posAfter = editor.getDoc().nodes[childId]!.position!
    expect(posAfter.x).toBe(posBefore.x)
    expect(posAfter.y).toBe(posBefore.y)
    // Interaction cleanup: no residual listeners after blur
    expect(wrapper.find('.mml-selection-marquee').exists()).toBe(false)
    wrapper.unmount()
  })

  it('suspends global undo/redo while editing', async () => {
    const editor = makeEditor()
    const { wrapper } = mountCanvas(editor)
    await wrapper.vm.$nextTick()

    const rootId = editor.getDoc().rootId
    const childId = editor.getDoc().nodes[rootId].childOrder[0]!

    // Add a node to create undoable history
    editor.addChild(rootId)
    const canUndoBefore = editor.canUndo()
    expect(canUndoBefore).toBe(true)

    // Enter editing mode
    editor.startEditing(childId)
    await wrapper.vm.$nextTick()

    // Spy on undo — it should NOT be called during editing
    const undoSpy = vi.spyOn(editor, 'undo')

    const evt = new KeyboardEvent('keydown', {
      key: 'z',
      metaKey: true,
      bubbles: true,
      cancelable: true,
    })
    document.dispatchEvent(evt)

    expect(undoSpy).not.toHaveBeenCalled()
    undoSpy.mockRestore()
    wrapper.unmount()
  })

  it('does not trigger global undo/redo in form fields', async () => {
    const editor = makeEditor()
    const { wrapper } = mountCanvas(editor)
    await wrapper.vm.$nextTick()

    editor.addChild(editor.getDoc().rootId)
    const undoSpy = vi.spyOn(editor, 'undo')

    // Create an input element and focus it
    const input = document.createElement('input')
    document.body.appendChild(input)
    input.focus()

    const evt = new KeyboardEvent('keydown', {
      key: 'z',
      metaKey: true,
      bubbles: true,
      cancelable: true,
    })
    document.dispatchEvent(evt)

    expect(undoSpy).not.toHaveBeenCalled()
    document.body.removeChild(input)
    undoSpy.mockRestore()
    wrapper.unmount()
  })

  it('triggers global undo outside form fields and editing', async () => {
    const editor = makeEditor()
    const { wrapper } = mountCanvas(editor)
    await wrapper.vm.$nextTick()

    editor.addChild(editor.getDoc().rootId)
    expect(editor.canUndo()).toBe(true)

    const undoSpy = vi.spyOn(editor, 'undo')

    // Focus the canvas (not a form field)
    const canvasEl = wrapper.find('.mml-canvas').element
    canvasEl.focus()

    const evt = new KeyboardEvent('keydown', {
      key: 'z',
      metaKey: true,
      bubbles: true,
      cancelable: true,
    })
    document.dispatchEvent(evt)

    expect(undoSpy).toHaveBeenCalled()
    undoSpy.mockRestore()
    wrapper.unmount()
  })

  it('passes real container dimensions to fitToScreen via Cmd+0', async () => {
    const editor = makeEditor()
    const { wrapper } = mountCanvas(editor)
    await wrapper.vm.$nextTick()

    // Set non-zero container client dimensions
    const canvasEl = wrapper.find('.mml-canvas').element as HTMLElement
    Object.defineProperty(canvasEl, 'clientWidth', {
      configurable: true,
      value: 1024,
    })
    Object.defineProperty(canvasEl, 'clientHeight', {
      configurable: true,
      value: 768,
    })

    const spy = vi.spyOn(editor, 'fitToScreen')

    // Cmd+0 is handled by the canvas keydown handler, not global
    const evt = new KeyboardEvent('keydown', {
      key: '0',
      metaKey: true,
      bubbles: true,
      cancelable: true,
    })
    canvasEl.dispatchEvent(evt)

    expect(spy).toHaveBeenCalledTimes(1)
    // Assert exact width/height arguments
    expect(spy).toHaveBeenCalledWith(1024, 768)
    spy.mockRestore()
    wrapper.unmount()
  })

  it('does not snap viewport back after manual pan when selectToCenter is false', async () => {
    const editor = makeEditor()
    const { wrapper } = mountCanvas(editor, { selectToCenter: false })
    await wrapper.vm.$nextTick()

    const rootId = editor.getDoc().rootId
    const childId = editor.getDoc().nodes[rootId].childOrder[0]!
    editor.select(childId)
    await wrapper.vm.$nextTick()

    // Wait for any initial reveal to settle
    await wrapper.vm.$nextTick()

    // Manually pan the viewport (simulate user dragging background)
    const vpAfterSelect = { ...editor.getState().viewport }
    editor.setViewport({
      x: vpAfterSelect.x + 500,
      y: vpAfterSelect.y + 500,
      zoom: vpAfterSelect.zoom,
    })
    await wrapper.vm.$nextTick()
    await wrapper.vm.$nextTick()

    // The viewport must NOT be snapped back solely because it moved
    const vpFinal = editor.getState().viewport
    expect(vpFinal.x).toBe(vpAfterSelect.x + 500)
    expect(vpFinal.y).toBe(vpAfterSelect.y + 500)
    wrapper.unmount()
  })
})
