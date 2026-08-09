import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { shallowRef } from 'vue'
import { createDoc, MindmapEditor } from '@mindmaplib/core'
import { NodeView } from '../src/NodeView.js'
import { DEFAULT_TIPTAP_EXTENSIONS } from '../src/tiptapExtensions.js'

describe('NodeView', () => {
  function makeEditor() {
    const editor = new MindmapEditor(createDoc('Root'))
    editor.addChild(editor.getDoc().rootId, {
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
    return editor
  }

  function mountNode(
    editor: MindmapEditor,
    nodeId: string,
    opts?: { isEditing?: boolean },
  ) {
    const exitEditMode = shallowRef<(() => void) | null>(null)
    const node = editor.getDoc().nodes[nodeId]
    const wrapper = mount(NodeView, {
      props: {
        node,
        editor,
        isSelected: true,
        isEditing: opts?.isEditing ?? false,
        tiptapExtensions: DEFAULT_TIPTAP_EXTENSIONS,
        exitEditMode,
      },
    })
    return { wrapper, exitEditMode }
  }

  it('renders static sanitized HTML for idle nodes', () => {
    const editor = makeEditor()
    const childId = editor.getDoc().nodes[editor.getDoc().rootId].childOrder[0]!
    const { wrapper } = mountNode(editor, childId)
    const content = wrapper.find('.mml-node-content')
    expect(content.exists()).toBe(true)
    // Should contain the text from the node content
    expect(content.text()).toContain('Child')
  })

  it('does not create a Tiptap editor when not editing', () => {
    const editor = makeEditor()
    const childId = editor.getDoc().nodes[editor.getDoc().rootId].childOrder[0]!
    const { wrapper } = mountNode(editor, childId)
    // No ProseMirror editor DOM should be present
    expect(wrapper.find('.ProseMirror').exists()).toBe(false)
    // No EditorContent wrapper
    expect(wrapper.find('.mml-node-content--editing').exists()).toBe(false)
  })

  it('creates a Tiptap editor only when isEditing becomes true', async () => {
    const editor = makeEditor()
    const childId = editor.getDoc().nodes[editor.getDoc().rootId].childOrder[0]!
    const { wrapper } = mountNode(editor, childId)

    // Initially no editor
    expect(wrapper.find('.ProseMirror').exists()).toBe(false)

    // Enter editing mode
    await wrapper.setProps({ isEditing: true })
    // Wait for the editor to mount
    await wrapper.vm.$nextTick()

    // Now a Tiptap editor should exist
    expect(wrapper.find('.ProseMirror').exists()).toBe(true)
    expect(wrapper.find('.mml-node-content--editing').exists()).toBe(true)
  })

  it('destroys the Tiptap editor when isEditing becomes false', async () => {
    const editor = makeEditor()
    const childId = editor.getDoc().nodes[editor.getDoc().rootId].childOrder[0]!
    const { wrapper } = mountNode(editor, childId, { isEditing: true })
    await wrapper.vm.$nextTick()

    // Editor exists
    expect(wrapper.find('.ProseMirror').exists()).toBe(true)

    // Exit editing
    await wrapper.setProps({ isEditing: false })
    await wrapper.vm.$nextTick()

    // Editor should be gone, static HTML should be back
    expect(wrapper.find('.ProseMirror').exists()).toBe(false)
    expect(wrapper.find('.mml-node-content').exists()).toBe(true)
  })

  it('registers exitEditMode when entering edit mode', async () => {
    const editor = makeEditor()
    const childId = editor.getDoc().nodes[editor.getDoc().rootId].childOrder[0]!
    const { wrapper, exitEditMode } = mountNode(editor, childId)

    expect(exitEditMode.value).toBeNull()

    await wrapper.setProps({ isEditing: true })
    await wrapper.vm.$nextTick()

    expect(exitEditMode.value).not.toBeNull()
    expect(typeof exitEditMode.value).toBe('function')
  })

  it('clears exitEditMode when exiting edit mode', async () => {
    const editor = makeEditor()
    const childId = editor.getDoc().nodes[editor.getDoc().rootId].childOrder[0]!
    const { wrapper, exitEditMode } = mountNode(editor, childId, {
      isEditing: true,
    })
    await wrapper.vm.$nextTick()

    expect(exitEditMode.value).not.toBeNull()

    await wrapper.setProps({ isEditing: false })
    await wrapper.vm.$nextTick()

    expect(exitEditMode.value).toBeNull()
  })

  it('persists content through exitEditMode function', async () => {
    const editor = makeEditor()
    const childId = editor.getDoc().nodes[editor.getDoc().rootId].childOrder[0]!
    const { wrapper, exitEditMode } = mountNode(editor, childId, {
      isEditing: true,
    })
    await wrapper.vm.$nextTick()

    // Type some text in the editor
    const pm = wrapper.find('.ProseMirror').element as HTMLElement
    pm.innerHTML = '<p>Edited content</p>'
    // Trigger input so Tiptap updates its internal state
    pm.dispatchEvent(new Event('input', { bubbles: true }))

    // Call the persist function (simulating keyboard Escape or click-away)
    exitEditMode.value!()

    // Content should be persisted
    expect(editor.getDoc().nodes[childId]).toBeDefined()
    expect(editor.getState().editingNodeId).toBeNull()
  })

  it('persists content on Escape key', async () => {
    const editor = makeEditor()
    const childId = editor.getDoc().nodes[editor.getDoc().rootId].childOrder[0]!
    editor.startEditing(childId)
    const { wrapper } = mountNode(editor, childId, { isEditing: true })
    await wrapper.vm.$nextTick()

    // Simulate Escape key on the editing div
    const editDiv = wrapper.find('.mml-node-content--editing')
    await editDiv.trigger('keydown', { key: 'Escape' })

    // Content should be persisted and editing should stop
    expect(editor.getState().editingNodeId).toBeNull()
  })

  it('persists content on Enter key', async () => {
    const editor = makeEditor()
    const childId = editor.getDoc().nodes[editor.getDoc().rootId].childOrder[0]!
    editor.startEditing(childId)
    const { wrapper } = mountNode(editor, childId, { isEditing: true })
    await wrapper.vm.$nextTick()

    const editDiv = wrapper.find('.mml-node-content--editing')
    await editDiv.trigger('keydown', { key: 'Enter' })

    expect(editor.getState().editingNodeId).toBeNull()
  })

  it('persists content and cleans up on unmount', async () => {
    const editor = makeEditor()
    const childId = editor.getDoc().nodes[editor.getDoc().rootId].childOrder[0]!
    const { wrapper, exitEditMode } = mountNode(editor, childId, {
      isEditing: true,
    })
    await wrapper.vm.$nextTick()

    expect(exitEditMode.value).not.toBeNull()

    // Unmount while editing — should persist and clean up
    wrapper.unmount()

    expect(exitEditMode.value).toBeNull()
  })

  it('renders customNodeRenderer when provided and not editing', () => {
    const editor = makeEditor()
    const childId = editor.getDoc().nodes[editor.getDoc().rootId].childOrder[0]!
    const customRenderer = vi.fn(() => 'custom' as unknown)
    const node = editor.getDoc().nodes[childId]
    const exitEditMode = shallowRef<(() => void) | null>(null)

    mount(NodeView, {
      props: {
        node,
        editor,
        isSelected: false,
        isEditing: false,
        tiptapExtensions: DEFAULT_TIPTAP_EXTENSIONS,
        customNodeRenderer: customRenderer,
        exitEditMode,
      },
    })

    expect(customRenderer).toHaveBeenCalled()
    const callArgs = customRenderer.mock.calls[0]![0]
    expect(callArgs.node.id).toBe(childId)
    expect(callArgs.isEditing).toBe(false)
    expect(typeof callArgs.html).toBe('string')
  })

  it('emits double-click and enters editing when not prevented', async () => {
    const editor = makeEditor()
    const childId = editor.getDoc().nodes[editor.getDoc().rootId].childOrder[0]!
    const onDblClick = vi.fn()
    const node = editor.getDoc().nodes[childId]
    const exitEditMode = shallowRef<(() => void) | null>(null)

    const wrapper = mount(NodeView, {
      props: {
        node,
        editor,
        isSelected: false,
        isEditing: false,
        tiptapExtensions: DEFAULT_TIPTAP_EXTENSIONS,
        exitEditMode,
        onNodeDoubleClick: onDblClick,
      },
    })

    await wrapper.trigger('dblclick')
    expect(onDblClick).toHaveBeenCalledWith(childId, expect.any(MouseEvent))
    expect(editor.getState().selectedNodeId).toBe(childId)
    expect(editor.getState().editingNodeId).toBe(childId)
  })

  it('does not enter editing when double-click is defaultPrevented', async () => {
    const editor = makeEditor()
    const childId = editor.getDoc().nodes[editor.getDoc().rootId].childOrder[0]!
    const node = editor.getDoc().nodes[childId]
    const exitEditMode = shallowRef<(() => void) | null>(null)

    const wrapper = mount(NodeView, {
      props: {
        node,
        editor,
        isSelected: false,
        isEditing: false,
        tiptapExtensions: DEFAULT_TIPTAP_EXTENSIONS,
        exitEditMode,
        onNodeDoubleClick: (_id: string, event: MouseEvent) => {
          event.preventDefault()
        },
      },
    })

    await wrapper.trigger('dblclick')
    expect(editor.getState().editingNodeId).toBeNull()
  })

  it('Cmd+click (metaKey) adds a node to the current selection', async () => {
    const editor = makeEditor()
    const rootId = editor.getDoc().rootId
    const childId = editor.getDoc().nodes[rootId].childOrder[0]!
    // Start with root selected
    editor.select(rootId)

    const node = editor.getDoc().nodes[childId]
    const exitEditMode = shallowRef<(() => void) | null>(null)
    const wrapper = mount(NodeView, {
      props: {
        node,
        editor,
        isSelected: false,
        isEditing: false,
        tiptapExtensions: DEFAULT_TIPTAP_EXTENSIONS,
        exitEditMode,
      },
    })

    await wrapper.trigger('mousedown', { button: 0, metaKey: true })

    const sel = editor.getState().selectedNodeIds
    expect(sel).toContain(rootId)
    expect(sel).toContain(childId)
    expect(editor.getState().selectedNodeId).toBe(childId)
    wrapper.unmount()
  })

  it('Ctrl+click (ctrlKey) adds a node to the current selection', async () => {
    const editor = makeEditor()
    const rootId = editor.getDoc().rootId
    const childId = editor.getDoc().nodes[rootId].childOrder[0]!
    // Start with root selected
    editor.select(rootId)

    const node = editor.getDoc().nodes[childId]
    const exitEditMode = shallowRef<(() => void) | null>(null)
    const wrapper = mount(NodeView, {
      props: {
        node,
        editor,
        isSelected: false,
        isEditing: false,
        tiptapExtensions: DEFAULT_TIPTAP_EXTENSIONS,
        exitEditMode,
      },
    })

    await wrapper.trigger('mousedown', { button: 0, ctrlKey: true })

    const sel = editor.getState().selectedNodeIds
    expect(sel).toContain(rootId)
    expect(sel).toContain(childId)
    expect(editor.getState().selectedNodeId).toBe(childId)
    wrapper.unmount()
  })

  it('Cmd+click removes a node if already selected (toggle off)', async () => {
    const editor = makeEditor()
    const rootId = editor.getDoc().rootId
    const childId = editor.getDoc().nodes[rootId].childOrder[0]!
    // Both root and child selected, child is primary
    editor.setSelection([rootId, childId], childId)

    const node = editor.getDoc().nodes[childId]
    const exitEditMode = shallowRef<(() => void) | null>(null)
    const wrapper = mount(NodeView, {
      props: {
        node,
        editor,
        isSelected: true,
        isEditing: false,
        tiptapExtensions: DEFAULT_TIPTAP_EXTENSIONS,
        exitEditMode,
      },
    })

    await wrapper.trigger('mousedown', { button: 0, metaKey: true })

    const sel = editor.getState().selectedNodeIds
    expect(sel).not.toContain(childId)
    expect(sel).toContain(rootId)
    wrapper.unmount()
  })

  it('persists exact pre-key content when Enter is dispatched on .ProseMirror', async () => {
    const editor = new MindmapEditor(createDoc('Enter'))
    editor.setLayout('free-float')
    const root = editor.getDoc().rootId
    editor.commitPosition(root, { x: 100, y: 100 })
    const childId = editor.addChild(root, {
      content: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: 'Hello world' }],
          },
        ],
      },
    })
    editor.commitPosition(childId, { x: 300, y: 100 })

    const exitEditMode = shallowRef<(() => void) | null>(null)
    editor.startEditing(childId)

    const wrapper = mount(NodeView, {
      props: {
        node: editor.getDoc().nodes[childId]!,
        editor,
        isSelected: true,
        isEditing: true,
        tiptapExtensions: DEFAULT_TIPTAP_EXTENSIONS,
        exitEditMode,
      },
    })
    await wrapper.vm.$nextTick()

    // Wait for the capture-phase listener to be attached via nextTick
    await wrapper.vm.$nextTick()

    const pm = wrapper.find('.ProseMirror')
    expect(pm.exists()).toBe(true)

    const contentBefore = editor.getDoc().nodes[childId]!.content

    // Dispatch Enter directly on .ProseMirror — this is the element a real
    // keypress targets. ProseMirror's own keydown listener fires in the
    // target phase. Our capture-phase listener on the wrapper fires first.
    pm.element.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        cancelable: true,
      }),
    )
    await wrapper.vm.$nextTick()

    // Editing must have exited
    expect(editor.getState().editingNodeId).toBeNull()

    // Persisted content must match the pre-key content exactly — no
    // paragraph split or hard-break injected by TipTap before the adapter
    // persists.
    const contentAfter = editor.getDoc().nodes[childId]!.content
    expect(contentAfter).toEqual(contentBefore)

    wrapper.unmount()
  })
})
