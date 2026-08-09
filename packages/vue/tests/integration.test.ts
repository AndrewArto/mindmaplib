import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { createDoc, MindmapEditor } from '@mindmaplib/core'
import { Mindmap } from '../src/Mindmap.js'
import { DEFAULT_TIPTAP_EXTENSIONS } from '../src/tiptapExtensions.js'

describe('Mindmap jsdom smoke / integration', () => {
  it('mounts against a real MindmapEditor with a populated tree', () => {
    const editor = new MindmapEditor(createDoc('Integration Test'))
    // Build a small tree
    const root = editor.getDoc().rootId
    const child1 = editor.addChild(root, {
      content: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: 'First child' }],
          },
        ],
      },
    })
    editor.addChild(root, {
      content: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: 'Second child' }],
          },
        ],
      },
    })
    editor.addChild(child1, {
      content: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: 'Grandchild' }],
          },
        ],
      },
    })

    const wrapper = mount(Mindmap, {
      props: {
        editor,
        tiptapExtensions: DEFAULT_TIPTAP_EXTENSIONS,
      },
    })

    // Canvas renders
    expect(wrapper.find('.mml-canvas').exists()).toBe(true)
    // Outline renders
    expect(wrapper.find('.mml-outline-tree').exists()).toBe(true)
    // Nodes are present
    const nodes = wrapper.findAll('[data-node-id]')
    expect(nodes.length).toBeGreaterThanOrEqual(2)
    // Outline treeitems are present
    const items = wrapper.findAll('[role="treeitem"]')
    expect(items.length).toBeGreaterThanOrEqual(2)
  })

  it('handles editor mutations after mount', async () => {
    const editor = new MindmapEditor(createDoc('Live'))
    const wrapper = mount(Mindmap, {
      props: { editor, tiptapExtensions: DEFAULT_TIPTAP_EXTENSIONS },
    })

    const nodesBefore = wrapper.findAll('[data-node-id]').length
    editor.addChild(editor.getDoc().rootId)
    await wrapper.vm.$nextTick()

    const nodesAfter = wrapper.findAll('[data-node-id]').length
    expect(nodesAfter).toBeGreaterThan(nodesBefore)
  })

  it('cleans up on unmount without errors', () => {
    const editor = new MindmapEditor(createDoc('Cleanup'))
    const wrapper = mount(Mindmap, {
      props: { editor, tiptapExtensions: DEFAULT_TIPTAP_EXTENSIONS },
    })
    expect(() => wrapper.unmount()).not.toThrow()
  })
})
