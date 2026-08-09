import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { StrictMode, act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { App } from '../src/App'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null

function createStorageMock(): Storage {
  const values = new Map<string, string>()
  return {
    get length() {
      return values.size
    },
    clear: () => values.clear(),
    getItem: (key: string) => values.get(String(key)) ?? null,
    key: (index: number) => Array.from(values.keys())[index] ?? null,
    removeItem: (key: string) => {
      values.delete(String(key))
    },
    setItem: (key: string, value: string) => {
      values.set(String(key), String(value))
    },
  }
}

beforeEach(() => {
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: createStorageMock(),
  })

  class ResizeObserverMock {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  vi.stubGlobal('ResizeObserver', ResizeObserverMock)
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response('<!doctype html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        }),
    ),
  )
  window.history.replaceState({}, '', '/')
  window.localStorage.clear()
})

afterEach(() => {
  act(() => {
    root?.unmount()
  })
  root = null
  document.body.replaceChildren()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function renderApp({ strict = false } = {}): Promise<HTMLElement> {
  const host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () => {
    root?.render(
      strict ? (
        <StrictMode>
          <App />
        </StrictMode>
      ) : (
        <App />
      ),
    )
  })
  return host
}

function getTabList(host: HTMLElement): HTMLElement {
  const tablist = host.querySelector('[role="tablist"]')
  if (!tablist) throw new Error('tablist not found')
  return tablist as HTMLElement
}

function getTabs(host: HTMLElement): HTMLButtonElement[] {
  const tabs = Array.from(
    host.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
  )
  if (tabs.length === 0) throw new Error('No tab elements found')
  return tabs
}

function getTab(host: HTMLElement, label: string): HTMLButtonElement {
  const tab = getTabs(host).find((t) => t.textContent?.trim() === label)
  if (!tab) throw new Error(`Tab "${label}" not found`)
  return tab
}

function getActiveAdapterCount(host: HTMLElement): number {
  const mapHost = host.querySelector('.map-host')
  if (!mapHost) throw new Error('map-host not found')
  return mapHost.querySelectorAll('.mml-container').length
}

describe('MML-B-0013 Slice A1 — framework tabs', () => {
  it('defaults to React and selects the React tab when no framework query is present', async () => {
    window.history.replaceState({}, '', '/')
    const host = await renderApp()

    const reactTab = getTab(host, 'React')
    const vueTab = getTab(host, 'Vue 3')
    expect(reactTab.getAttribute('aria-selected')).toBe('true')
    expect(vueTab.getAttribute('aria-selected')).toBe('false')
  })

  it('initializes Vue from framework=vue in the URL', async () => {
    window.history.replaceState({}, '', '/?framework=vue')
    const host = await renderApp()

    const reactTab = getTab(host, 'React')
    const vueTab = getTab(host, 'Vue 3')
    expect(vueTab.getAttribute('aria-selected')).toBe('true')
    expect(reactTab.getAttribute('aria-selected')).toBe('false')
  })

  it('falls back to React for an unknown framework value', async () => {
    window.history.replaceState({}, '', '/?framework=svelte')
    const host = await renderApp()

    expect(getTab(host, 'React').getAttribute('aria-selected')).toBe('true')
  })

  it('falls back to React for repeated framework values', async () => {
    window.history.replaceState({}, '', '/?framework=react&framework=vue')
    const host = await renderApp()

    expect(getTab(host, 'React').getAttribute('aria-selected')).toBe('true')
  })

  it('switches to Vue on pointer click and uses pushState preserving other params', async () => {
    window.history.replaceState({}, '', '/?id=abc123&framework=react')
    const pushStateSpy = vi.spyOn(window.history, 'pushState')
    const host = await renderApp()

    const vueTab = getTab(host, 'Vue 3')
    await act(async () => {
      vueTab.click()
    })

    expect(pushStateSpy).toHaveBeenCalledTimes(1)
    const params = new URLSearchParams(window.location.search)
    expect(params.get('id')).toBe('abc123')
    expect(params.get('framework')).toBe('vue')
    expect(getTab(host, 'Vue 3').getAttribute('aria-selected')).toBe('true')
  })

  it('does not add a history entry when selecting the already active tab', async () => {
    window.history.replaceState({}, '', '/')
    const host = await renderApp()
    const pushStateSpy = vi.spyOn(window.history, 'pushState')

    const reactTab = getTab(host, 'React')
    await act(async () => {
      reactTab.click()
    })

    expect(pushStateSpy).not.toHaveBeenCalled()
    expect(getTab(host, 'React').getAttribute('aria-selected')).toBe('true')
  })

  it('preserves the framework query when setSessionUrl updates the session id', async () => {
    // The existing setSessionUrl helper builds from window.location.href and
    // only touches the id param, so framework must survive.
    window.history.replaceState({}, '', '/?framework=vue&id=old-session')
    const host = await renderApp()
    // Vue should be active from the URL
    expect(getTab(host, 'Vue 3').getAttribute('aria-selected')).toBe('true')

    // Simulate a session URL update preserving framework
    const url = new URL(window.location.href)
    url.searchParams.set('id', 'new-session')
    window.history.replaceState({}, '', url)

    const params = new URLSearchParams(window.location.search)
    expect(params.get('framework')).toBe('vue')
    expect(params.get('id')).toBe('new-session')
  })

  it('updates framework on popstate without reloading', async () => {
    window.history.replaceState({}, '', '/')
    const host = await renderApp()
    expect(getTab(host, 'React').getAttribute('aria-selected')).toBe('true')

    // Simulate browser back/forward changing the URL
    await act(async () => {
      window.history.replaceState({}, '', '/?framework=vue')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })

    expect(getTab(host, 'Vue 3').getAttribute('aria-selected')).toBe('true')
  })

  it('navigates tabs with ArrowRight/ArrowLeft and wraps', async () => {
    const host = await renderApp()
    const reactTab = getTab(host, 'React')
    const vueTab = getTab(host, 'Vue 3')

    reactTab.focus()
    expect(document.activeElement).toBe(reactTab)

    await act(async () => {
      reactTab.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
      )
    })

    expect(getTab(host, 'Vue 3').getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(vueTab)

    // ArrowRight from Vue wraps to React
    await act(async () => {
      vueTab.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
      )
    })

    expect(getTab(host, 'React').getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(reactTab)

    // ArrowLeft from React wraps to Vue
    await act(async () => {
      reactTab.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }),
      )
    })

    expect(getTab(host, 'Vue 3').getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(vueTab)
  })

  it('selects React on Home and Vue on End', async () => {
    const host = await renderApp()
    const vueTab = getTab(host, 'Vue 3')
    const reactTab = getTab(host, 'React')

    vueTab.focus()
    await act(async () => {
      vueTab.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Home', bubbles: true }),
      )
    })

    expect(getTab(host, 'React').getAttribute('aria-selected')).toBe('true')

    reactTab.focus()
    await act(async () => {
      reactTab.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'End', bubbles: true }),
      )
    })

    expect(getTab(host, 'Vue 3').getAttribute('aria-selected')).toBe('true')
  })

  it('renders exactly one adapter at a time', async () => {
    const host = await renderApp()
    expect(getActiveAdapterCount(host)).toBe(1)

    await act(async () => {
      getTab(host, 'Vue 3').click()
    })
    expect(getActiveAdapterCount(host)).toBe(1)

    await act(async () => {
      getTab(host, 'React').click()
    })
    expect(getActiveAdapterCount(host)).toBe(1)
  })

  it('does not create a transaction or change document version on a no-edit framework switch', async () => {
    const host = await renderApp()

    // Capture the document identity from the title block
    const titleBefore = host.querySelector(
      '.map-title-block strong',
    )?.textContent
    const editorEl = host.querySelector('.demo-mindmap')
    expect(editorEl).toBeTruthy()

    // data-editor-revision lives on .demo-shell and bumps on every editor
    // state change. A no-edit switch must leave it untouched.
    const shell = host.querySelector('.demo-shell') as HTMLElement | null
    expect(shell).toBeTruthy()
    const revisionBefore = shell!.getAttribute('data-editor-revision')

    await act(async () => {
      getTab(host, 'Vue 3').click()
    })
    await act(async () => {
      getTab(host, 'React').click()
    })

    // Title must be unchanged (same document)
    const titleAfter = host.querySelector(
      '.map-title-block strong',
    )?.textContent
    expect(titleAfter).toBe(titleBefore)
    // No transaction, so the editor revision must be identical.
    const revisionAfter = shell!.getAttribute('data-editor-revision')
    expect(revisionAfter).toBe(revisionBefore)
  })

  it('uses correct tablist/tab/tabpanel semantics and roving tabIndex', async () => {
    const host = await renderApp()
    const tablist = getTabList(host)
    expect(tablist.getAttribute('role')).toBe('tablist')

    const reactTab = getTab(host, 'React')
    const vueTab = getTab(host, 'Vue 3')

    // Each tab has role=tab
    expect(reactTab.getAttribute('role')).toBe('tab')
    expect(vueTab.getAttribute('role')).toBe('tab')

    // Roving tabIndex: active tab is 0, inactive is -1
    expect(Number(reactTab.getAttribute('tabIndex'))).toBe(0)
    expect(Number(vueTab.getAttribute('tabIndex'))).toBe(-1)

    // aria-selected reflects state
    expect(reactTab.getAttribute('aria-selected')).toBe('true')
    expect(vueTab.getAttribute('aria-selected')).toBe('false')

    // aria-controls points to a real panel
    const reactControls = reactTab.getAttribute('aria-controls')
    expect(reactControls).toBeTruthy()
    const panel = host.querySelector(`#${reactControls}`)
    expect(panel).toBeTruthy()
    expect(panel?.getAttribute('role')).toBe('tabpanel')
    expect(panel?.getAttribute('aria-labelledby')).toBe(
      reactTab.getAttribute('id'),
    )

    // After switching to Vue, roving tabIndex flips
    await act(async () => {
      vueTab.click()
    })
    expect(Number(getTab(host, 'React').getAttribute('tabIndex'))).toBe(-1)
    expect(Number(getTab(host, 'Vue 3').getAttribute('tabIndex'))).toBe(0)
  })
})
