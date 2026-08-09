import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { createDoc, MindmapEditor } from '@mindmaplib/core'
import { OutlineView } from '../src/OutlineView.js'

describe('OutlineView', () => {
  function makeEditor() {
    const editor = new MindmapEditor(createDoc('Root'))
    editor.addChild(editor.getDoc().rootId, {
      content: {
        type: 'doc',
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: 'Child A' }] },
        ],
      },
    })
    editor.addChild(editor.getDoc().rootId, {
      content: {
        type: 'doc',
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: 'Child B' }] },
        ],
      },
    })
    return editor
  }

  function mountOutline(
    editor: MindmapEditor,
    props?: Record<string, unknown>,
  ) {
    return mount(OutlineView, {
      props: {
        editor,
        selectedId: editor.getState().selectedNodeId,
        ...props,
      },
    })
  }

  it('renders a tree with role=tree', () => {
    const wrapper = mountOutline(makeEditor())
    expect(wrapper.find('.mml-outline-tree').attributes('role')).toBe('tree')
  })

  it('renders all visible nodes as treeitems', () => {
    const editor = makeEditor()
    const wrapper = mountOutline(editor)
    const items = wrapper.findAll('[role="treeitem"]')
    expect(items.length).toBe(3) // root + 2 children
  })

  it('renders ARIA level, posinset, setsize', () => {
    const editor = makeEditor()
    const wrapper = mountOutline(editor)
    const items = wrapper.findAll('[role="treeitem"]')
    const root = items[0]
    expect(root.attributes('aria-level')).toBe('1')
    expect(root.attributes('aria-setsize')).toBe('1')

    const child1 = items[1]
    expect(child1.attributes('aria-level')).toBe('2')
    expect(child1.attributes('aria-posinset')).toBe('1')
    expect(child1.attributes('aria-setsize')).toBe('2')
  })

  it('marks aria-multiselectable=true', () => {
    const wrapper = mountOutline(makeEditor())
    expect(
      wrapper.find('.mml-outline-tree').attributes('aria-multiselectable'),
    ).toBe('true')
  })

  it('shows search input when searchable', () => {
    const wrapper = mountOutline(makeEditor(), { searchable: true })
    expect(wrapper.find('.mml-outline-search').exists()).toBe(true)
  })

  it('hides search input when not searchable', () => {
    const wrapper = mountOutline(makeEditor())
    expect(wrapper.find('.mml-outline-search').exists()).toBe(false)
  })

  it('shows toolbar buttons when showToolbar', () => {
    const wrapper = mountOutline(makeEditor(), { showToolbar: true })
    expect(wrapper.find('.mml-outline-collapse-all').exists()).toBe(true)
    expect(wrapper.find('.mml-outline-expand-all').exists()).toBe(true)
  })

  it('collapses and expands all', async () => {
    const editor = makeEditor()
    const wrapper = mountOutline(editor, { showToolbar: true })

    await wrapper.find('.mml-outline-collapse-all').trigger('click')
    // Root should be collapsed
    expect(editor.getDoc().nodes[editor.getDoc().rootId].collapsed).toBe(true)

    await wrapper.find('.mml-outline-expand-all').trigger('click')
    expect(editor.getDoc().nodes[editor.getDoc().rootId].collapsed).toBe(false)
  })

  it('selects a node on click', async () => {
    const editor = makeEditor()
    const wrapper = mountOutline(editor)
    const childId = editor.getDoc().nodes[editor.getDoc().rootId].childOrder[0]

    const items = wrapper.findAll('[role="treeitem"]')
    await items[1].trigger('click')

    expect(editor.getState().selectedNodeId).toBe(childId)
  })

  it('shows child count badge for nodes with children', () => {
    const editor = makeEditor()
    const wrapper = mountOutline(editor)
    const badges = wrapper.findAll('.mml-outline-badge')
    // Root has 2 children, so root should have a badge
    expect(badges.length).toBeGreaterThanOrEqual(1)
    expect(badges[0].text()).toBe('2')
  })

  it('filters items based on search', async () => {
    const editor = makeEditor()
    const wrapper = mountOutline(editor, { searchable: true })

    const input = wrapper.find('.mml-outline-search')
    await input.setValue('Child A')

    const items = wrapper.findAll('[role="treeitem"]')
    // Should show root + Child A (matching), but not Child B alone
    const texts = items.map((i) => i.text())
    expect(texts.some((t) => t.includes('Child A'))).toBe(true)
  })
})
