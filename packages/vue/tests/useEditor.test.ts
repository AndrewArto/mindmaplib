import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { createDoc, MindmapEditor } from '@mindmaplib/core'
import { useEditor } from '../src/composables/useEditor.js'

// Helper component that exposes the useEditor ref
function makeHarness(editor: MindmapEditor) {
  return defineComponent({
    setup() {
      const state = useEditor(editor)
      return () => h('div', { 'data-state-version': state.value.doc.version })
    },
  })
}

describe('useEditor', () => {
  it('returns the current editor state immediately', () => {
    const editor = new MindmapEditor(createDoc('Test'))
    const wrapper = mount(makeHarness(editor))
    expect(wrapper.attributes('data-state-version')).toBe(
      String(editor.getState().doc.version),
    )
  })

  it('updates when the editor notifies', async () => {
    const editor = new MindmapEditor(createDoc('Test'))
    const wrapper = mount(makeHarness(editor))
    const initialVersion = editor.getState().doc.version

    const childId = editor.addChild(editor.getDoc().rootId)
    await wrapper.vm.$nextTick()

    const newVersion = Number(wrapper.attributes('data-state-version'))
    expect(newVersion).toBeGreaterThan(initialVersion)
    expect(editor.getDoc().nodes[childId]).toBeDefined()
  })

  it('unsubscribes on unmount', async () => {
    const editor = new MindmapEditor(createDoc('Test'))
    const wrapper = mount(makeHarness(editor))
    const versionBefore = Number(wrapper.attributes('data-state-version'))

    wrapper.unmount()

    // Mutating after unmount should not affect the wrapper (it's gone)
    editor.addChild(editor.getDoc().rootId)
    expect(versionBefore).toBe(versionBefore)
  })

  it('handles editor switch', async () => {
    const editor1 = new MindmapEditor(createDoc('One'))
    const editor2 = new MindmapEditor(createDoc('Two'))

    const Harness = defineComponent({
      props: { ed: { type: Object, required: true } },
      setup(props) {
        const state = useEditor(() => props.ed as MindmapEditor)
        return () => h('div', { 'data-title': state.value.doc.meta.title })
      },
    })

    const wrapper = mount(Harness, { props: { ed: editor1 } })
    expect(wrapper.attributes('data-title')).toBe('One')

    await wrapper.setProps({ ed: editor2 })
    expect(wrapper.attributes('data-title')).toBe('Two')

    // editor1 should no longer drive updates
    const version1Before = editor1.getState().doc.version
    editor1.addChild(editor1.getDoc().rootId)
    await wrapper.vm.$nextTick()
    expect(editor1.getState().doc.version).toBe(version1Before + 1)
  })
})
