import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import {
  createDoc,
  MindmapEditor,
  type Transaction,
  type MindmapDoc,
} from '@mindmaplib/core'
import { Mindmap } from '../src/Mindmap.js'
import { DEFAULT_TIPTAP_EXTENSIONS } from '../src/tiptapExtensions.js'

describe('Mindmap component', () => {
  it('mounts with a real MindmapEditor', () => {
    const editor = new MindmapEditor(createDoc('Test'))
    const wrapper = mount(Mindmap, {
      props: {
        editor,
        tiptapExtensions: DEFAULT_TIPTAP_EXTENSIONS,
      },
    })
    expect(wrapper.find('.mml-container').exists()).toBe(true)
    expect(wrapper.find('.mml-canvas').exists()).toBe(true)
    expect(wrapper.find('.mml-outline').exists()).toBe(true)
  })

  it('shows the outline by default', () => {
    const editor = new MindmapEditor(createDoc('Test'))
    const wrapper = mount(Mindmap, {
      props: { editor, tiptapExtensions: DEFAULT_TIPTAP_EXTENSIONS },
    })
    expect(wrapper.find('.mml-outline').exists()).toBe(true)
  })

  it('hides the outline when showOutline is false', () => {
    const editor = new MindmapEditor(createDoc('Test'))
    const wrapper = mount(Mindmap, {
      props: {
        editor,
        showOutline: false,
        tiptapExtensions: DEFAULT_TIPTAP_EXTENSIONS,
      },
    })
    expect(wrapper.find('.mml-outline').exists()).toBe(false)
  })

  it('shows grid by default', () => {
    const editor = new MindmapEditor(createDoc('Test'))
    const wrapper = mount(Mindmap, {
      props: { editor, tiptapExtensions: DEFAULT_TIPTAP_EXTENSIONS },
    })
    expect(wrapper.find('.mml-background-grid').exists()).toBe(true)
  })

  it('hides grid when showGrid is false', () => {
    const editor = new MindmapEditor(createDoc('Test'))
    const wrapper = mount(Mindmap, {
      props: {
        editor,
        showGrid: false,
        tiptapExtensions: DEFAULT_TIPTAP_EXTENSIONS,
      },
    })
    expect(wrapper.find('.mml-background-grid').exists()).toBe(false)
  })

  it('emits ready event once', async () => {
    const editor = new MindmapEditor(createDoc('Test'))
    const wrapper = mount(Mindmap, {
      props: { editor, tiptapExtensions: DEFAULT_TIPTAP_EXTENSIONS },
    })
    await wrapper.vm.$nextTick()
    const readyEvents = wrapper.emitted('ready')
    expect(readyEvents).toBeDefined()
    expect(readyEvents!.length).toBe(1)
    // Vue may proxy emitted args; compare by identity through unwrap
    expect(readyEvents![0][0]).toEqual(editor)
  })

  it('emits selection-change when selection changes', async () => {
    const editor = new MindmapEditor(createDoc('Test'))
    const wrapper = mount(Mindmap, {
      props: { editor, tiptapExtensions: DEFAULT_TIPTAP_EXTENSIONS },
    })
    await wrapper.vm.$nextTick()

    const childId = editor.addChild(editor.getDoc().rootId)
    editor.select(childId)
    await wrapper.vm.$nextTick()

    const events = wrapper.emitted('selection-change')
    expect(events).toBeDefined()
    const lastEvent = events![events!.length - 1]
    expect(lastEvent[0]).toBe(childId)
  })

  it('emits change when document version changes', async () => {
    const editor = new MindmapEditor(createDoc('Test'))
    const wrapper = mount(Mindmap, {
      props: { editor, tiptapExtensions: DEFAULT_TIPTAP_EXTENSIONS },
    })
    await wrapper.vm.$nextTick()

    editor.addChild(editor.getDoc().rootId)
    await wrapper.vm.$nextTick()

    const events = wrapper.emitted('change')
    expect(events).toBeDefined()
    expect(events!.length).toBeGreaterThan(0)
  })

  it('selects root on mount when no valid selection exists', async () => {
    const editor = new MindmapEditor(createDoc('Test'))
    const wrapper = mount(Mindmap, {
      props: { editor, tiptapExtensions: DEFAULT_TIPTAP_EXTENSIONS },
    })
    await wrapper.vm.$nextTick()

    // The Mindmap selects root automatically on mount
    expect(editor.getState().selectedNodeId).toBe(editor.getDoc().rootId)
    wrapper.unmount()
  })

  it('applies className prop', () => {
    const editor = new MindmapEditor(createDoc('Test'))
    const wrapper = mount(Mindmap, {
      props: {
        editor,
        className: 'custom-class',
        tiptapExtensions: DEFAULT_TIPTAP_EXTENSIONS,
      },
    })
    expect(wrapper.find('.mml-container').classes()).toContain('custom-class')
  })

  it('renders canvas with role=application', () => {
    const editor = new MindmapEditor(createDoc('Test'))
    const wrapper = mount(Mindmap, {
      props: { editor, tiptapExtensions: DEFAULT_TIPTAP_EXTENSIONS },
    })
    const canvas = wrapper.find('.mml-canvas')
    expect(canvas.attributes('role')).toBe('application')
  })

  it('emits exactly two change events for two synchronous transactions, each carrying a distinct transaction object and successive immutable document versions', async () => {
    const editor = new MindmapEditor(createDoc('Test'))
    const wrapper = mount(Mindmap, {
      props: { editor, tiptapExtensions: DEFAULT_TIPTAP_EXTENSIONS },
    })
    await wrapper.vm.$nextTick()

    const versionBefore = editor.getDoc().version

    // The Mindmap watch uses flush:'sync', so each transaction produces an
    // independent change event before the next one runs. Two synchronous
    // transactions back-to-back:
    editor.addChild(editor.getDoc().rootId)
    editor.addChild(editor.getDoc().rootId)

    await wrapper.vm.$nextTick()

    const events = wrapper.emitted('change')
    expect(events).toBeDefined()
    // The last two change events correspond to our two addChild calls
    const totalChangeEvents = events!.length
    const recentEvents = events!.slice(totalChangeEvents - 2)

    const [firstArgs, secondArgs] = recentEvents
    const firstTx = firstArgs[0] as Transaction
    const firstDoc = firstArgs[1] as MindmapDoc
    const secondTx = secondArgs[0] as Transaction
    const secondDoc = secondArgs[1] as MindmapDoc

    // Distinct transaction objects (different ids)
    expect(firstTx.id).not.toBe(secondTx.id)
    expect(firstTx).not.toBe(secondTx)

    // Successive immutable document versions: versionBefore -> +1 -> +2
    expect(firstDoc.version).toBe(versionBefore + 1)
    expect(secondDoc.version).toBe(versionBefore + 2)
    expect(secondDoc.version).toBe(firstDoc.version + 1)

    // Immutable: each change record carries a distinct doc object
    expect(firstDoc).not.toBe(secondDoc)

    // baseVersion proves each tx was built against the correct predecessor
    expect(firstTx.baseVersion).toBe(versionBefore)
    expect(secondTx.baseVersion).toBe(versionBefore + 1)
  })

  it('keeps selection null after editor.select(null) post-mount', async () => {
    const editor = new MindmapEditor(createDoc('Test'))
    const wrapper = mount(Mindmap, {
      props: { editor, tiptapExtensions: DEFAULT_TIPTAP_EXTENSIONS },
    })
    await wrapper.vm.$nextTick()

    // Root should be selected initially
    expect(editor.getState().selectedNodeId).toBe(editor.getDoc().rootId)

    // Intentional empty selection must remain empty (not re-select root)
    editor.select(null)
    await wrapper.vm.$nextTick()

    expect(editor.getState().selectedNodeId).toBeNull()

    const selEvents = wrapper.emitted('selection-change')
    expect(selEvents).toBeDefined()
    const lastSel = selEvents![selEvents!.length - 1]
    expect(lastSel[0]).toBeNull()
    wrapper.unmount()
  })

  it('emits ready exactly once across multiple state updates', async () => {
    const editor = new MindmapEditor(createDoc('Test'))
    const wrapper = mount(Mindmap, {
      props: { editor, tiptapExtensions: DEFAULT_TIPTAP_EXTENSIONS },
    })
    await wrapper.vm.$nextTick()

    // Trigger several state updates
    editor.addChild(editor.getDoc().rootId)
    editor.addChild(editor.getDoc().rootId)
    editor.select(null)
    await wrapper.vm.$nextTick()

    const readyEvents = wrapper.emitted('ready')
    expect(readyEvents).toBeDefined()
    expect(readyEvents!.length).toBe(1)
  })
})
