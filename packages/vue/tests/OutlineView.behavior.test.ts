import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createDoc, MindmapEditor } from '@mindmaplib/core'
import { OutlineView } from '../src/OutlineView.js'

describe('OutlineView behavior contracts', () => {
  function makeEditor() {
    const editor = new MindmapEditor(createDoc('Root'))
    editor.addChild(editor.getDoc().rootId, {
      content: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: 'Child A' }],
          },
        ],
      },
    })
    editor.addChild(editor.getDoc().rootId, {
      content: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: 'Child B' }],
          },
        ],
      },
    })
    const childA = editor.getDoc().nodes[editor.getDoc().rootId].childOrder[0]!
    editor.addChild(childA, {
      content: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: 'Grandchild A1' }],
          },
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
      attachTo: document.body,
      props: {
        editor,
        selectedId: editor.getState().selectedNodeId,
        ...props,
      },
    })
  }

  it('supports roving focus with ArrowDown/ArrowUp', async () => {
    const editor = makeEditor()
    const wrapper = mountOutline(editor)
    await wrapper.vm.$nextTick()

    // Focus the first treeitem directly
    const items = wrapper.findAll('[role="treeitem"]')
    await items[0]!.element.focus()
    await items[0]!.trigger('focus')
    await wrapper.vm.$nextTick()

    // ArrowDown should move focus to next item
    await items[0]!.trigger('keydown', { key: 'ArrowDown' })
    await wrapper.vm.$nextTick()

    const itemsAfter = wrapper.findAll('[role="treeitem"]')
    expect(itemsAfter[1]!.attributes('tabindex')).toBe('0')
    wrapper.unmount()
  })

  it('supports Home/End navigation', async () => {
    const editor = makeEditor()
    const wrapper = mountOutline(editor)
    await wrapper.vm.$nextTick()

    // Focus the first item
    const items = wrapper.findAll('[role="treeitem"]')
    await items[0]!.element.focus()
    await items[0]!.trigger('focus')
    await wrapper.vm.$nextTick()

    // Move to second item
    await items[0]!.trigger('keydown', { key: 'ArrowDown' })
    await wrapper.vm.$nextTick()

    // Home should focus first item
    const itemsMid = wrapper.findAll('[role="treeitem"]')
    await itemsMid[1]!.trigger('keydown', { key: 'Home' })
    await wrapper.vm.$nextTick()

    const itemsAfter = wrapper.findAll('[role="treeitem"]')
    expect(itemsAfter[0]!.attributes('tabindex')).toBe('0')

    // End should focus last item
    await itemsAfter[0]!.trigger('keydown', { key: 'End' })
    await wrapper.vm.$nextTick()

    const itemsFinal = wrapper.findAll('[role="treeitem"]')
    const lastIdx = itemsFinal.length - 1
    expect(itemsFinal[lastIdx]!.attributes('tabindex')).toBe('0')
    wrapper.unmount()
  })

  it('Enter selects the focused node', async () => {
    const editor = makeEditor()
    const wrapper = mountOutline(editor)
    await wrapper.vm.$nextTick()

    // Focus the second item (Child A)
    const items = wrapper.findAll('[role="treeitem"]')
    await items[1]!.element.focus()
    await items[1]!.trigger('focus')
    await wrapper.vm.$nextTick()

    const childAId =
      editor.getDoc().nodes[editor.getDoc().rootId].childOrder[0]!

    await items[1]!.trigger('keydown', { key: 'Enter' })
    await wrapper.vm.$nextTick()

    expect(editor.getState().selectedNodeId).toBe(childAId)
    wrapper.unmount()
  })

  it('Space selects the focused node', async () => {
    const editor = makeEditor()
    const wrapper = mountOutline(editor)
    await wrapper.vm.$nextTick()

    const items = wrapper.findAll('[role="treeitem"]')
    await items[1]!.element.focus()
    await items[1]!.trigger('focus')
    await wrapper.vm.$nextTick()

    const childAId =
      editor.getDoc().nodes[editor.getDoc().rootId].childOrder[0]!

    await items[1]!.trigger('keydown', { key: ' ' })
    await wrapper.vm.$nextTick()

    expect(editor.getState().selectedNodeId).toBe(childAId)
    wrapper.unmount()
  })

  it('F2 starts editing the focused node', async () => {
    const editor = makeEditor()
    const wrapper = mountOutline(editor)
    await wrapper.vm.$nextTick()

    const items = wrapper.findAll('[role="treeitem"]')
    await items[1]!.element.focus()
    await items[1]!.trigger('focus')
    await wrapper.vm.$nextTick()

    const childAId =
      editor.getDoc().nodes[editor.getDoc().rootId].childOrder[0]!

    await items[1]!.trigger('keydown', { key: 'F2' })
    await wrapper.vm.$nextTick()

    expect(editor.getState().editingNodeId).toBe(childAId)
    wrapper.unmount()
  })

  it('root deletion is a no-op', async () => {
    const editor = makeEditor()
    const wrapper = mountOutline(editor)
    await wrapper.vm.$nextTick()

    const items = wrapper.findAll('[role="treeitem"]')
    await items[0]!.element.focus()
    await items[0]!.trigger('focus')
    await wrapper.vm.$nextTick()

    const nodeCountBefore = Object.keys(editor.getDoc().nodes).length

    await items[0]!.trigger('keydown', { key: 'Delete' })
    await wrapper.vm.$nextTick()

    const nodeCountAfter = Object.keys(editor.getDoc().nodes).length
    expect(nodeCountAfter).toBe(nodeCountBefore)
    wrapper.unmount()
  })

  it('Escape clears selection', async () => {
    const editor = makeEditor()
    const childAId =
      editor.getDoc().nodes[editor.getDoc().rootId].childOrder[0]!
    editor.select(childAId)
    const wrapper = mountOutline(editor, { selectedId: childAId })
    await wrapper.vm.$nextTick()

    const items = wrapper.findAll('[role="treeitem"]')
    await items[1]!.element.focus()
    await items[1]!.trigger('focus')
    await wrapper.vm.$nextTick()

    await items[1]!.trigger('keydown', { key: 'Escape' })
    await wrapper.vm.$nextTick()

    expect(editor.getState().selectedNodeId).toBeNull()
    wrapper.unmount()
  })

  it('rejects drag-drop cycle (dropping parent into its own child)', async () => {
    const editor = makeEditor()
    const wrapper = mountOutline(editor)
    await wrapper.vm.$nextTick()

    const rootId = editor.getDoc().rootId
    const childAId = editor.getDoc().nodes[rootId].childOrder[0]!
    const items = wrapper.findAll('[role="treeitem"]')

    const parentIdBefore = editor.getDoc().nodes[childAId]!.parentId

    // Try to drag childA into its own grandchild (cycle)
    await items[1]!.trigger('dragstart', {
      dataTransfer: { setData: vi.fn(), getData: () => childAId },
    })
    const gcEl = items[2]!.element as HTMLElement
    vi.spyOn(gcEl, 'getBoundingClientRect').mockReturnValue({
      top: 0,
      height: 40,
      left: 0,
      width: 200,
      right: 200,
      bottom: 40,
      x: 0,
      y: 0,
      toJSON: () => {},
    } as DOMRect)
    await items[2]!.trigger('dragover', {
      clientY: 20,
      currentTarget: gcEl,
      dataTransfer: { dropEffect: 'move' },
      preventDefault: vi.fn(),
    })
    await items[2]!.trigger('drop', {
      dataTransfer: { getData: () => childAId },
      preventDefault: vi.fn(),
    })
    await wrapper.vm.$nextTick()

    const parentIdAfter = editor.getDoc().nodes[childAId]!.parentId
    expect(parentIdAfter).toBe(parentIdBefore)
    wrapper.unmount()
  })

  it('rejects root sibling drops (before/after root)', async () => {
    const editor = makeEditor()
    const wrapper = mountOutline(editor)
    await wrapper.vm.$nextTick()

    const rootId = editor.getDoc().rootId
    const childAId = editor.getDoc().nodes[rootId].childOrder[0]!

    const items = wrapper.findAll('[role="treeitem"]')
    const childCountBefore = editor.getDoc().nodes[rootId]!.childOrder.length

    await items[1]!.trigger('dragstart', {
      dataTransfer: { setData: vi.fn(), getData: () => childAId },
    })
    const rootEl = items[0]!.element as HTMLElement
    vi.spyOn(rootEl, 'getBoundingClientRect').mockReturnValue({
      top: 0,
      height: 40,
      left: 0,
      width: 200,
      right: 200,
      bottom: 40,
      x: 0,
      y: 0,
      toJSON: () => {},
    } as DOMRect)
    await items[0]!.trigger('dragover', {
      clientY: 5,
      currentTarget: rootEl,
      dataTransfer: { dropEffect: 'move' },
      preventDefault: vi.fn(),
    })
    await items[0]!.trigger('drop', {
      dataTransfer: { getData: () => childAId },
      preventDefault: vi.fn(),
    })
    await wrapper.vm.$nextTick()

    const childCountAfter = editor.getDoc().nodes[rootId]!.childOrder.length
    expect(childCountAfter).toBe(childCountBefore)
    wrapper.unmount()
  })

  it('moves node inside another node via drag-drop', async () => {
    const editor = makeEditor()
    const wrapper = mountOutline(editor)
    await wrapper.vm.$nextTick()

    const rootId = editor.getDoc().rootId
    const childBId = editor.getDoc().nodes[rootId].childOrder[1]!
    const childAId = editor.getDoc().nodes[rootId].childOrder[0]!

    const items = wrapper.findAll('[role="treeitem"]')

    await items[2]!.trigger('dragstart', {
      dataTransfer: { setData: vi.fn(), getData: () => childBId },
    })
    const childAEl = items[1]!.element as HTMLElement
    vi.spyOn(childAEl, 'getBoundingClientRect').mockReturnValue({
      top: 0,
      height: 40,
      left: 0,
      width: 200,
      right: 200,
      bottom: 40,
      x: 0,
      y: 0,
      toJSON: () => {},
    } as DOMRect)
    await items[1]!.trigger('dragover', {
      clientY: 20,
      currentTarget: childAEl,
      dataTransfer: { dropEffect: 'move' },
      preventDefault: vi.fn(),
    })
    await items[1]!.trigger('drop', {
      dataTransfer: { getData: () => childBId },
      preventDefault: vi.fn(),
    })
    await wrapper.vm.$nextTick()

    expect(editor.getDoc().nodes[childBId]!.parentId).toBe(childAId)
    wrapper.unmount()
  })

  it('restores visible state after collapse and re-expand', async () => {
    const editor = makeEditor()
    const wrapper = mountOutline(editor, { showToolbar: true })
    await wrapper.vm.$nextTick()

    let items = wrapper.findAll('[role="treeitem"]')
    expect(items.length).toBe(4)

    await wrapper.find('.mml-outline-collapse-all').trigger('click')
    await wrapper.vm.$nextTick()

    items = wrapper.findAll('[role="treeitem"]')
    expect(items.length).toBe(1)

    await wrapper.find('.mml-outline-expand-all').trigger('click')
    await wrapper.vm.$nextTick()

    items = wrapper.findAll('[role="treeitem"]')
    expect(items.length).toBe(4)
    wrapper.unmount()
  })

  it('search filters visible items and restores after clearing search', async () => {
    const editor = makeEditor()
    const wrapper = mountOutline(editor, { searchable: true })
    await wrapper.vm.$nextTick()

    const input = wrapper.find('.mml-outline-search')
    await input.setValue('Child A')
    await wrapper.vm.$nextTick()

    let items = wrapper.findAll('[role="treeitem"]')
    expect(items.length).toBeGreaterThanOrEqual(2)

    await input.setValue('')
    await wrapper.vm.$nextTick()

    items = wrapper.findAll('[role="treeitem"]')
    expect(items.length).toBe(4)
    wrapper.unmount()
  })

  it('explicit parent collapse hides selected grandchild and stays collapsed', async () => {
    const editor = makeEditor()
    const rootId = editor.getDoc().rootId
    const childAId = editor.getDoc().nodes[rootId].childOrder[0]!
    const grandchildId = editor.getDoc().nodes[childAId].childOrder[0]!

    // Select the grandchild — this auto-expands childA (ephemeral)
    editor.select(grandchildId)
    const wrapper = mountOutline(editor, { selectedId: grandchildId })
    await wrapper.vm.$nextTick()

    // Grandchild should be visible (parent auto-expanded)
    let items = wrapper.findAll('[role="treeitem"]')
    const gcVisibleBefore = items.some(
      (w) => w.attributes('data-outline-node-id') === grandchildId,
    )
    expect(gcVisibleBefore).toBe(true)

    // Explicitly collapse childA (the ancestor)
    editor.toggleCollapsed(childAId)
    await wrapper.vm.$nextTick()

    // Grandchild should now be hidden
    items = wrapper.findAll('[role="treeitem"]')
    const gcVisibleAfter = items.some(
      (w) => w.attributes('data-outline-node-id') === grandchildId,
    )
    expect(gcVisibleAfter).toBe(false)

    // childA must stay collapsed — the doc mutation must NOT re-add ephemeral
    items = wrapper.findAll('[role="treeitem"]')
    const childAItem = items.find(
      (w) => w.attributes('data-outline-node-id') === childAId,
    )
    expect(childAItem?.attributes('aria-expanded')).toBe('false')
    wrapper.unmount()
  })
})
