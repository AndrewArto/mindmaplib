import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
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
  Reflect.deleteProperty(navigator, 'clipboard')
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function renderApp(): Promise<HTMLElement> {
  const host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () => {
    root?.render(<App />)
  })
  return host
}

function getTab(host: HTMLElement, label: string): HTMLButtonElement {
  const tab = Array.from(
    host.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
  ).find((t) => t.textContent?.trim() === label)
  if (!tab) throw new Error(`Tab "${label}" not found`)
  return tab
}

function getButton(host: HTMLElement, label: string): HTMLButtonElement {
  const button = host.querySelector(
    `button[aria-label="${label}"]`,
  ) as HTMLButtonElement | null
  if (!button) throw new Error(`Button not found: ${label}`)
  return button
}

function findLink(
  host: HTMLElement,
  label: string,
): HTMLAnchorElement | undefined {
  return Array.from(host.querySelectorAll('a')).find(
    (a) => a.textContent?.trim() === label,
  )
}

describe('MML-B-0013 Slice A2 — framework-dependent developer panel', () => {
  it('shows the React heading, command, and package link by default', async () => {
    const host = await renderApp()

    expect(host.querySelector('h1')?.textContent).toBe(
      'Embeddable rich-text mind maps for React',
    )
    expect(host.querySelector('.developer-install code')?.textContent).toBe(
      'npm install @mindmaplib/core @mindmaplib/react',
    )
    expect(findLink(host, 'View React package')?.href).toBe(
      'https://www.npmjs.com/package/@mindmaplib/react',
    )
  })

  it('switches heading, command, and package link to Vue on framework switch', async () => {
    const host = await renderApp()

    await act(async () => {
      getTab(host, 'Vue 3').click()
    })

    expect(host.querySelector('h1')?.textContent).toBe(
      'Embeddable rich-text mind maps for Vue 3',
    )
    expect(host.querySelector('.developer-install code')?.textContent).toBe(
      'npm install @mindmaplib/core @mindmaplib/vue',
    )
    expect(findLink(host, 'View Vue package')?.href).toBe(
      'https://www.npmjs.com/package/@mindmaplib/vue',
    )
  })

  it('copies the currently visible install command for the active framework', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })

    const host = await renderApp()
    await act(async () => {
      getTab(host, 'Vue 3').click()
    })

    await act(async () => {
      getButton(host, 'Copy npm install command').click()
      await Promise.resolve()
    })

    expect(writeText).toHaveBeenCalledWith(
      'npm install @mindmaplib/core @mindmaplib/vue',
    )
  })

  it('resets copy status to idle on framework switch so stale text is not shown', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })

    const host = await renderApp()
    const status = host.querySelector('[role="status"]')

    // Copy on React → success
    await act(async () => {
      getButton(host, 'Copy npm install command').click()
      await new Promise((resolve) => window.setTimeout(resolve, 0))
    })
    expect(status?.textContent).toBe('Install command copied.')

    // Switch to Vue → status resets to idle
    await act(async () => {
      getTab(host, 'Vue 3').click()
    })
    expect(status?.textContent).toBe('')
  })

  it('resets copy status on popstate-driven framework switch so stale text is not shown', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })

    const host = await renderApp()
    const status = host.querySelector('[role="status"]')

    // Copy on React -> success
    await act(async () => {
      getButton(host, 'Copy npm install command').click()
      await new Promise((resolve) => window.setTimeout(resolve, 0))
    })
    expect(status?.textContent).toBe('Install command copied.')
    expect(writeText).toHaveBeenCalledWith(
      'npm install @mindmaplib/core @mindmaplib/react',
    )

    // Browser back/forward changes the URL to vue and fires popstate
    await act(async () => {
      window.history.replaceState({}, '', '/?framework=vue')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })

    // Vue is now active
    expect(host.querySelector('h1')?.textContent).toBe(
      'Embeddable rich-text mind maps for Vue 3',
    )
    expect(getTab(host, 'Vue 3').getAttribute('aria-selected')).toBe('true')
    // Stale copy status is cleared
    expect(status?.textContent).toBe('')
  })

  it('keeps an open example panel open and shows Vue source on popstate framework switch', async () => {
    const host = await renderApp()

    // Open the React example
    await act(async () => {
      getButton(host, 'View React example').click()
    })
    expect(
      getButton(host, 'Hide React example').getAttribute('aria-expanded'),
    ).toBe('true')
    const reactPanel = host.querySelector('#framework-example-panel')
    expect(reactPanel?.textContent).toContain(
      "import { Mindmap } from '@mindmaplib/react'",
    )

    // Browser back/forward changes the URL to vue and fires popstate
    await act(async () => {
      window.history.replaceState({}, '', '/?framework=vue')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })

    // Example stays open (now shows Hide Vue example) with Vue source
    expect(
      getButton(host, 'Hide Vue example').getAttribute('aria-expanded'),
    ).toBe('true')
    const vuePanel = host.querySelector('#framework-example-panel')
    expect(vuePanel?.textContent).toContain(
      "import { Mindmap } from '@mindmaplib/vue'",
    )
  })

  it('keeps the example disclosure open across a framework switch and shows the new source', async () => {
    const host = await renderApp()

    // Open React example
    await act(async () => {
      getButton(host, 'View React example').click()
    })

    expect(
      getButton(host, 'Hide React example').getAttribute('aria-expanded'),
    ).toBe('true')
    const reactPanel = host.querySelector('#framework-example-panel')
    expect(reactPanel?.textContent).toContain(
      "import { Mindmap } from '@mindmaplib/react'",
    )

    // Switch to Vue — example stays open, shows Vue source
    await act(async () => {
      getTab(host, 'Vue 3').click()
    })

    expect(
      getButton(host, 'Hide Vue example').getAttribute('aria-expanded'),
    ).toBe('true')
    const vuePanel = host.querySelector('#framework-example-panel')
    expect(vuePanel?.textContent).toContain(
      "import { Mindmap } from '@mindmaplib/vue'",
    )
    expect(vuePanel?.textContent).toContain('<script setup lang="ts">')
  })

  it('places the framework tablist beside the h1 in a developer-heading-row wrapper', async () => {
    const host = await renderApp()

    const headingRow = host.querySelector('.developer-heading-row')
    expect(headingRow).toBeTruthy()

    const h1 = headingRow?.querySelector('h1#developer-heading')
    expect(h1).toBeTruthy()

    const tablist = headingRow?.querySelector('[role="tablist"]')
    expect(tablist).toBeTruthy()

    // The heading row contains the h1 (inside developer-copy) and the
    // tablist (framework-tabs) beside it.
    expect(headingRow?.contains(h1 ?? null)).toBe(true)
    expect(headingRow?.contains(tablist ?? null)).toBe(true)
  })

  it('preserves framework-neutral shared content across framework switches', async () => {
    const host = await renderApp()

    const kicker = host.querySelector('.developer-kicker')?.textContent
    const summary = host.querySelector('.developer-summary')?.textContent
    const githubHref = findLink(host, 'View on GitHub')?.href
    const coreHref = findLink(host, 'View core package')?.href

    await act(async () => {
      getTab(host, 'Vue 3').click()
    })

    expect(host.querySelector('.developer-kicker')?.textContent).toBe(kicker)
    expect(host.querySelector('.developer-summary')?.textContent).toBe(summary)
    expect(findLink(host, 'View on GitHub')?.href).toBe(githubHref)
    expect(findLink(host, 'View core package')?.href).toBe(coreHref)
  })
})
