import { describe, it, expect, vi } from 'vitest'
import { shallowRef } from 'vue'
import { createDoc, MindmapEditor } from '@mindmaplib/core'
import { useKeyboard } from '../src/composables/useKeyboard.js'
import type { MindmapNode } from '@mindmaplib/core'

describe('useKeyboard', () => {
  function setup(options?: { confirmDelete?: (node: MindmapNode) => boolean }) {
    const editor = new MindmapEditor(createDoc('Test'))
    const rootId = editor.getDoc().rootId
    const childId = editor.addChild(rootId, {
      content: {
        type: 'doc',
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: 'Child' }] },
        ],
      },
    })
    editor.select(childId)
    const exitEditMode = shallowRef<(() => void) | null>(null)
    const handlers = useKeyboard(editor, exitEditMode, options?.confirmDelete)
    return { editor, rootId, childId, exitEditMode, handlers }
  }

  function key(
    key: string,
    opts?: {
      shift?: boolean
      meta?: boolean
      ctrl?: boolean
    },
  ): KeyboardEvent {
    return new KeyboardEvent('keydown', {
      key,
      shiftKey: opts?.shift ?? false,
      metaKey: opts?.meta ?? false,
      ctrlKey: opts?.ctrl ?? false,
      bubbles: true,
      cancelable: true,
    })
  }

  it('adds a child with Tab', () => {
    const { editor, rootId, handlers } = setup()
    editor.select(rootId)
    const before = Object.keys(editor.getDoc().nodes).length
    handlers.onKeyDown(key('Tab'))
    expect(Object.keys(editor.getDoc().nodes).length).toBe(before + 1)
  })

  it('adds a sibling with Enter (not on root)', () => {
    const { editor, rootId, childId, handlers } = setup()
    editor.select(childId)
    const before = Object.keys(editor.getDoc().nodes).length
    handlers.onKeyDown(key('Enter'))
    expect(Object.keys(editor.getDoc().nodes).length).toBe(before + 1)

    // Root should not get a sibling
    editor.select(rootId)
    const rootBefore = Object.keys(editor.getDoc().nodes).length
    handlers.onKeyDown(key('Enter'))
    expect(Object.keys(editor.getDoc().nodes).length).toBe(rootBefore)
  })

  it('promotes with Shift+Tab', () => {
    const { editor, rootId, childId, handlers } = setup()
    const grandchildId = editor.addChild(childId)
    editor.select(grandchildId)
    const node = editor.getDoc().nodes[grandchildId]
    expect(node?.parentId).toBe(childId)

    handlers.onKeyDown(key('Tab', { shift: true }))
    const updated = editor.getDoc().nodes[grandchildId]
    expect(updated?.parentId).toBe(rootId)
  })

  it('navigates with arrow keys', () => {
    const { editor, rootId, childId, handlers } = setup()
    editor.select(childId)

    handlers.onKeyDown(key('ArrowLeft'))
    expect(editor.getState().selectedNodeId).toBe(rootId)

    handlers.onKeyDown(key('ArrowRight'))
    expect(editor.getState().selectedNodeId).toBe(childId)
  })

  it('navigates next/prev with ArrowDown/ArrowUp', () => {
    const { editor, rootId, childId, handlers } = setup()
    const child2Id = editor.addChild(rootId)
    editor.select(rootId)

    handlers.onKeyDown(key('ArrowDown'))
    expect(editor.getState().selectedNodeId).toBe(childId)

    handlers.onKeyDown(key('ArrowDown'))
    expect(editor.getState().selectedNodeId).toBe(child2Id)

    handlers.onKeyDown(key('ArrowUp'))
    expect(editor.getState().selectedNodeId).toBe(childId)
  })

  it('enters editing with Space', () => {
    const { editor, childId, handlers } = setup()
    editor.select(childId)
    handlers.onKeyDown(key(' '))
    expect(editor.getState().editingNodeId).toBe(childId)
  })

  it('enters editing with F2', () => {
    const { editor, childId, handlers } = setup()
    editor.select(childId)
    handlers.onKeyDown(key('F2'))
    expect(editor.getState().editingNodeId).toBe(childId)
  })

  it('clears selection with Escape', () => {
    const { editor, childId, handlers } = setup()
    editor.select(childId)
    handlers.onKeyDown(key('Escape'))
    expect(editor.getState().selectedNodeId).toBeNull()
  })

  it('protects root from deletion', () => {
    const { editor, rootId, handlers } = setup()
    editor.select(rootId)
    const before = Object.keys(editor.getDoc().nodes).length
    handlers.onKeyDown(key('Delete'))
    expect(Object.keys(editor.getDoc().nodes).length).toBe(before)
  })

  it('deletes a leaf node', () => {
    const { editor, childId, handlers } = setup()
    editor.select(childId)
    handlers.onKeyDown(key('Delete'))
    expect(editor.getDoc().nodes[childId]).toBeUndefined()
  })

  it('zooms in with Cmd/Ctrl+plus', () => {
    const { editor, handlers } = setup()
    const before = editor.getState().viewport.zoom
    handlers.onKeyDown(key('=', { meta: true }))
    expect(editor.getState().viewport.zoom).toBeGreaterThan(before)
  })

  it('zooms out with Cmd/Ctrl+-', () => {
    const { editor, handlers } = setup()
    editor.setViewport({ x: 0, y: 0, zoom: 2 })
    const before = editor.getState().viewport.zoom
    handlers.onKeyDown(key('-', { meta: true }))
    expect(editor.getState().viewport.zoom).toBeLessThan(before)
  })

  it('clamps zoom to max 4.0', () => {
    const { editor, handlers } = setup()
    editor.setViewport({ x: 0, y: 0, zoom: 3.9 })
    handlers.onKeyDown(key('=', { meta: true }))
    expect(editor.getState().viewport.zoom).toBeLessThanOrEqual(4.0)
  })

  it('clamps zoom to min 0.1', () => {
    const { editor, handlers } = setup()
    editor.setViewport({ x: 0, y: 0, zoom: 0.11 })
    handlers.onKeyDown(key('-', { meta: true }))
    expect(editor.getState().viewport.zoom).toBeGreaterThanOrEqual(0.1)
  })

  it('is suspended during editing except Escape', () => {
    const { editor, childId, exitEditMode, handlers } = setup()
    editor.select(childId)
    editor.startEditing(childId)

    // Tab should not add a child while editing
    const before = Object.keys(editor.getDoc().nodes).length
    handlers.onKeyDown(key('Tab'))
    expect(Object.keys(editor.getDoc().nodes).length).toBe(before)

    // Escape should exit editing
    let exitCalled = false
    exitEditMode.value = () => {
      exitCalled = true
      editor.stopEditing()
    }
    handlers.onKeyDown(key('Escape'))
    expect(exitCalled).toBe(true)
    expect(editor.getState().editingNodeId).toBeNull()
  })

  it('falls back to stopEditing when exit function is stale', () => {
    const { editor, childId, handlers } = setup()
    editor.select(childId)
    editor.startEditing(childId)
    // exitEditMode.value is null — simulates stale/missing exit fn
    handlers.onKeyDown(key('Escape'))
    expect(editor.getState().editingNodeId).toBeNull()
  })

  it('confirms deletion of subtree via confirmDelete', async () => {
    const confirmDelete = vi.fn(() => true)
    const { editor, childId, handlers } = setup({ confirmDelete })
    editor.addChild(childId) // make childId a subtree
    editor.select(childId)

    handlers.onKeyDown(key('Delete'))

    // Wait for async confirm
    await vi.waitFor(() => {
      expect(editor.getDoc().nodes[childId]).toBeUndefined()
    })
    expect(confirmDelete).toHaveBeenCalled()
  })

  it('does not delete when confirmDelete returns false', async () => {
    const confirmDelete = vi.fn(() => false)
    const { editor, childId, handlers } = setup({ confirmDelete })
    editor.addChild(childId)
    editor.select(childId)

    handlers.onKeyDown(key('Delete'))

    await vi.waitFor(() => {
      expect(confirmDelete).toHaveBeenCalled()
    })
    expect(editor.getDoc().nodes[childId]).toBeDefined()
  })
})
