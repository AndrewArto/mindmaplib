import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { createDoc, MindmapEditor } from '@mindmaplib/core'
import { CanvasView } from '../src/CanvasView.js'
import { DEFAULT_TIPTAP_EXTENSIONS } from '../src/tiptapExtensions.js'
import { shallowRef } from 'vue'

describe('CanvasView', () => {
  function makeEditor() {
    const editor = new MindmapEditor(createDoc('Test'))
    editor.addChild(editor.getDoc().rootId, {
      content: {
        type: 'doc',
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: 'Child' }] },
        ],
      },
    })
    return editor
  }

  function mountCanvas(editor: MindmapEditor, props?: Record<string, unknown>) {
    const exitEditMode = shallowRef<(() => void) | null>(null)
    const wrapper = mount(CanvasView, {
      props: {
        editor,
        showGrid: true,
        gridType: 'dots' as const,
        tiptapExtensions: DEFAULT_TIPTAP_EXTENSIONS,
        exitEditMode,
        ...props,
      },
    })
    return { wrapper, exitEditMode }
  }

  it('renders the canvas with role=application', () => {
    const { wrapper } = mountCanvas(makeEditor())
    expect(wrapper.find('.mml-canvas').attributes('role')).toBe('application')
  })

  it('is keyboard-focusable (tabindex=0)', () => {
    const { wrapper } = mountCanvas(makeEditor())
    expect(wrapper.find('.mml-canvas').attributes('tabindex')).toBe('0')
  })

  it('renders the grid', () => {
    const { wrapper } = mountCanvas(makeEditor())
    expect(wrapper.find('.mml-background-grid').exists()).toBe(true)
  })

  it('hides grid when showGrid is false', () => {
    const { wrapper } = mountCanvas(makeEditor(), { showGrid: false })
    expect(wrapper.find('.mml-background-grid').exists()).toBe(false)
  })

  it('renders nodes with data-node-id', () => {
    const editor = makeEditor()
    const { wrapper } = mountCanvas(editor)
    const nodes = wrapper.findAll('[data-node-id]')
    expect(nodes.length).toBeGreaterThanOrEqual(2) // root + child
  })

  it('renders SVG edges for parent-child pairs', () => {
    const editor = makeEditor()
    editor.setLayout('free-float')
    // Set positions so edges render
    const rootId = editor.getDoc().rootId
    const childId = editor.getDoc().nodes[rootId].childOrder[0]
    editor.commitPosition(rootId, { x: 0, y: 0 })
    if (childId) editor.commitPosition(childId, { x: 100, y: 50 })
    const { wrapper } = mountCanvas(editor)
    const edges = wrapper.findAll('.mml-edge')
    expect(edges.length).toBeGreaterThanOrEqual(1)
  })

  it('zooms on wheel (cursor-centered, clamped)', async () => {
    const editor = makeEditor()
    const { wrapper } = mountCanvas(editor)
    const canvasEl = wrapper.find('.mml-canvas').element
    const initialZoom = editor.getState().viewport.zoom

    // jsdom MouseEvent properties are readonly, so dispatch a native event
    const wheelEvent = new WheelEvent('wheel', {
      deltaY: -100,
      clientX: 100,
      clientY: 100,
      bubbles: true,
      cancelable: true,
    })
    canvasEl.dispatchEvent(wheelEvent)
    await wrapper.vm.$nextTick()

    expect(editor.getState().viewport.zoom).not.toBe(initialZoom)
  })

  it('supports different grid types', () => {
    const editor = makeEditor()
    const { wrapper: dotsWrapper } = mountCanvas(editor)
    expect(dotsWrapper.find('.mml-background-grid--dots').exists()).toBe(true)

    const editor2 = makeEditor()
    const { wrapper: linesWrapper } = mountCanvas(editor2, {
      gridType: 'lines',
    })
    expect(linesWrapper.find('.mml-background-grid--lines').exists()).toBe(true)

    const editor3 = makeEditor()
    const { wrapper: noneWrapper } = mountCanvas(editor3, { gridType: 'none' })
    expect(noneWrapper.find('.mml-background-grid').exists()).toBe(false)
  })
})
