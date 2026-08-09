import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, h, ref } from 'vue'
import { createDoc, MindmapEditor } from '@mindmaplib/core'
import { useNodeMeasures } from '../src/composables/useNodeMeasures.js'

describe('useNodeMeasures', () => {
  it('reports measured node sizes to the editor', async () => {
    const editor = new MindmapEditor(createDoc('Test'))
    editor.addChild(editor.getDoc().rootId)

    const Harness = defineComponent({
      setup() {
        const containerRef = ref<HTMLElement | null>(null)
        useNodeMeasures(editor, containerRef)
        return () =>
          h('div', { ref: containerRef }, [
            h('div', {
              'data-node-id': editor.getDoc().rootId,
              style: 'width: 100px; height: 50px;',
            }),
          ])
      },
    })

    const wrapper = mount(Harness)
    // useNodeMeasures observes elements via watchEffect, which runs after mount.
    // Wait for nextTick to allow the effect to run, then the synchronous
    // observeNodes() call will have populated initial measures.
    await wrapper.vm.$nextTick()

    const measures = editor.getNodeMeasures()
    expect(measures[editor.getDoc().rootId]).toBeDefined()
    expect(measures[editor.getDoc().rootId].width).toBeGreaterThan(0)
    expect(measures[editor.getDoc().rootId].height).toBeGreaterThan(0)
  })

  it('does not crash when ResizeObserver is unavailable', () => {
    const original = globalThis.ResizeObserver
    // @ts-expect-error intentionally deleting for test
    delete globalThis.ResizeObserver

    const editor = new MindmapEditor(createDoc('Test'))

    const Harness = defineComponent({
      setup() {
        const containerRef = ref<HTMLElement | null>(null)
        useNodeMeasures(editor, containerRef)
        return () => h('div', { ref: containerRef })
      },
    })

    expect(() => mount(Harness)).not.toThrow()

    globalThis.ResizeObserver = original
  })

  it('disconnects on unmount', async () => {
    const editor = new MindmapEditor(createDoc('Test'))
    const setNodeMeasuresSpy = vi.spyOn(editor, 'setNodeMeasures')

    const Harness = defineComponent({
      setup() {
        const containerRef = ref<HTMLElement | null>(null)
        useNodeMeasures(editor, containerRef)
        return () =>
          h('div', { ref: containerRef }, [
            h('div', {
              'data-node-id': editor.getDoc().rootId,
              style: 'width: 100px;',
            }),
          ])
      },
    })

    const wrapper = mount(Harness)
    const callsBefore = setNodeMeasuresSpy.mock.calls.length
    wrapper.unmount()

    // After unmount, the observer should be disconnected — no more calls
    expect(setNodeMeasuresSpy.mock.calls.length).toBe(callsBefore)
    setNodeMeasuresSpy.mockRestore()
  })
})
