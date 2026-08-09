import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { StrictMode, act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import {
  createDoc,
  MindmapEditor,
  type MindmapEditor as MindmapEditorType,
} from '@mindmaplib/core'
import { nextTick } from 'vue'
import { VueMindmapHost } from '../src/VueMindmapHost'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null

beforeEach(() => {
  class ResizeObserverMock {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  globalThis.ResizeObserver =
    ResizeObserverMock as unknown as typeof ResizeObserver
})

afterEach(() => {
  act(() => {
    root?.unmount()
  })
  root = null
  document.body.replaceChildren()
})

async function renderHost(
  props: Parameters<typeof VueMindmapHost>[0],
  strict = false,
): Promise<HTMLElement> {
  const host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () => {
    root?.render(
      strict ? (
        <StrictMode>
          <VueMindmapHost {...props} />
        </StrictMode>
      ) : (
        <VueMindmapHost {...props} />
      ),
    )
  })
  return host
}

describe('VueMindmapHost', () => {
  it('mounts the Vue Mindmap component and renders canvas and outline', async () => {
    const editor: MindmapEditorType = new MindmapEditor(
      createDoc('Vue host test'),
    )

    const host = await renderHost({
      editor,
      showOutline: true,
      layoutMode: 'tree-horizontal',
      outlineWidth: 280,
    })

    // The Vue adapter renders an .mml-container with a canvas role inside
    expect(host.querySelector('.mml-container')).toBeTruthy()
    expect(host.querySelector('.mml-canvas')).toBeTruthy()
    expect(host.querySelector('[role="application"]')).toBeTruthy()
  })

  it('renders the demo-mindmap className', async () => {
    const editor = new MindmapEditor(createDoc('className test'))

    const host = await renderHost({
      editor,
      showOutline: true,
      layoutMode: 'tree-horizontal',
      outlineWidth: 280,
      className: 'demo-mindmap',
    })

    expect(host.querySelector('.demo-mindmap')).toBeTruthy()
  })

  it('reflects editor state updates reactively without remounting', async () => {
    const editor = new MindmapEditor(createDoc('Reactive test'))
    const host = await renderHost({
      editor,
      showOutline: true,
      layoutMode: 'tree-horizontal',
      outlineWidth: 280,
    })

    // Capture the container identity before the editor mutation.
    const containerBefore = host.querySelector('.mml-container')
    expect(containerBefore).toBeTruthy()

    // Add a child node — the editor subscription drives the Vue re-render.
    act(() => {
      editor.addChild(editor.getDoc().rootId, {
        content: { type: 'doc', content: [{ type: 'paragraph' }] },
      })
    })

    // Flush the Vue scheduler deterministically inside React act instead of
    // relying on an arbitrary timer.
    await act(async () => {
      await nextTick()
    })

    // The canvas should reflect the new node.
    const nodeElements = host.querySelectorAll('[data-node-id]')
    expect(nodeElements.length).toBeGreaterThanOrEqual(2)

    // The same container element must remain — proving no remount occurred.
    const containerAfter = host.querySelector('.mml-container')
    expect(containerAfter).toBe(containerBefore)
  })

  it('unmounts cleanly leaving no Vue app or DOM nodes behind', async () => {
    const editor = new MindmapEditor(createDoc('Unmount test'))
    const host = await renderHost({
      editor,
      showOutline: true,
      layoutMode: 'tree-horizontal',
      outlineWidth: 280,
    })

    act(() => {
      root?.unmount()
    })
    root = null

    expect(host.children.length).toBe(0)
  })

  it('survives React StrictMode double-mount without leaving artifacts', async () => {
    const editor = new MindmapEditor(createDoc('StrictMode test'))
    const host = await renderHost(
      {
        editor,
        showOutline: true,
        layoutMode: 'tree-horizontal',
        outlineWidth: 280,
      },
      true,
    )

    // After StrictMode settles, only one container should exist
    const containers = host.querySelectorAll('.mml-container')
    expect(containers.length).toBe(1)

    act(() => {
      root?.unmount()
    })
    root = null
    expect(host.children.length).toBe(0)
  })

  it('updates showOutline prop reactively', async () => {
    const editor = new MindmapEditor(createDoc('Toggle outline test'))
    const host = await renderHost({
      editor,
      showOutline: true,
      layoutMode: 'tree-horizontal',
      outlineWidth: 280,
    })

    expect(host.querySelector('.mml-outline-wrapper')).toBeTruthy()

    await act(async () => {
      root?.render(
        <VueMindmapHost
          editor={editor}
          showOutline={false}
          layoutMode="tree-horizontal"
          outlineWidth={280}
        />,
      )
    })

    expect(host.querySelector('.mml-outline-wrapper')).toBeFalsy()
  })
})
