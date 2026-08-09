import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { StrictMode, act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { deserialize, serialize, type MindmapDoc } from '@mindmaplib/core'
import { App } from '../src/App'
import { createSampleDocuments } from '../src/sample'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null
const originalLocalStorageDescriptor = Object.getOwnPropertyDescriptor(
  window,
  'localStorage',
)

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
  window.localStorage.clear()
  if (originalLocalStorageDescriptor) {
    Object.defineProperty(
      window,
      'localStorage',
      originalLocalStorageDescriptor,
    )
  } else {
    Reflect.deleteProperty(window, 'localStorage')
  }
  Reflect.deleteProperty(navigator, 'clipboard')
  vi.unstubAllGlobals()
})

async function waitForExpectation(assertion: () => void): Promise<void> {
  let lastError: unknown
  for (let i = 0; i < 40; i += 1) {
    try {
      assertion()
      return
    } catch (error) {
      lastError = error
      await act(async () => {
        await new Promise((resolve) => window.setTimeout(resolve, 25))
      })
    }
  }
  throw lastError
}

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

function getButton(host: HTMLElement, label: string): HTMLButtonElement {
  const button = host.querySelector(
    `button[aria-label="${label}"]`,
  ) as HTMLButtonElement | null
  if (!button) throw new Error(`Button not found: ${label}`)
  return button
}

function getTab(host: HTMLElement, label: string): HTMLButtonElement {
  const tab = Array.from(
    host.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
  ).find((t) => t.textContent?.trim() === label)
  if (!tab) throw new Error(`Tab "${label}" not found`)
  return tab
}

function getDemoShell(host: HTMLElement): HTMLElement {
  const shell = host.querySelector('.demo-shell')
  if (!shell) throw new Error('demo-shell not found')
  return shell as HTMLElement
}

/**
 * A fetch fixture that serves a single pre-existing session derived from a
 * sample document. PUTs to that session record the save and echo back the
 * saved version. This isolates autosave behavior from bootstrap/create paths.
 */
function singleSessionFetch(source: MindmapDoc): {
  putCount: () => number
  mock: typeof fetch
} {
  let puts = 0
  const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url.endsWith('/api/sessions') && !init?.method) {
      return new Response(
        JSON.stringify([
          {
            id: source.id,
            title: source.meta.title,
            updated: source.meta.updated,
            version: source.version,
          },
        ]),
        { headers: { 'Content-Type': 'application/json' } },
      )
    }
    if (url.endsWith(`/api/sessions/${source.id}`) && !init?.method) {
      return new Response(
        JSON.stringify({ id: source.id, doc: serialize(source) }),
        { headers: { 'Content-Type': 'application/json' } },
      )
    }
    if (url.endsWith(`/api/sessions/${source.id}`) && init?.method === 'PUT') {
      puts += 1
      const body = JSON.parse(String(init.body)) as { doc: string }
      const saved = deserialize(body.doc)
      return new Response(
        JSON.stringify({
          saved: true,
          conflict: false,
          currentVersion: saved.version,
        }),
        { headers: { 'Content-Type': 'application/json' } },
      )
    }
    return new Response(JSON.stringify({ error: 'unexpected request' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    })
  }) as unknown as typeof fetch
  return { putCount: () => puts, mock }
}

describe('MML-B-0013 Slice B — framework-neutral shell autosave', () => {
  it('schedules exactly one D1 PUT when a document transaction happens on the React adapter', async () => {
    const source = createSampleDocuments()[0]!
    const { putCount, mock } = singleSessionFetch(source)
    vi.mocked(fetch).mockImplementation(mock)

    const host = await renderApp()
    await waitForExpectation(() => {
      expect(host.querySelector('.session-button.active')).toBeTruthy()
    })

    const collapseButton = host.querySelector(
      'button[aria-label="Collapse"]',
    ) as HTMLButtonElement
    expect(collapseButton).toBeTruthy()

    await act(async () => {
      collapseButton.click()
      await new Promise((resolve) => window.setTimeout(resolve, 2200))
    })

    expect(putCount()).toBe(1)
  })

  it('schedules exactly one D1 PUT when a document transaction happens on the Vue adapter', async () => {
    const source = createSampleDocuments()[0]!
    const { putCount, mock } = singleSessionFetch(source)
    vi.mocked(fetch).mockImplementation(mock)

    const host = await renderApp()
    await waitForExpectation(() => {
      expect(host.querySelector('.session-button.active')).toBeTruthy()
    })

    // Switch to Vue first — the Vue host has no onChange callback, so the
    // save must come from the shell subscription.
    await act(async () => {
      getTab(host, 'Vue 3').click()
    })
    await waitForExpectation(() => {
      expect(host.querySelector('.mml-container')).toBeTruthy()
    })

    const collapseButton = host.querySelector(
      'button[aria-label="Collapse"]',
    ) as HTMLButtonElement
    expect(collapseButton).toBeTruthy()

    await act(async () => {
      collapseButton.click()
      await new Promise((resolve) => window.setTimeout(resolve, 2200))
    })

    expect(putCount()).toBe(1)
  })

  it('does not schedule a D1 save on a no-edit React<->Vue switch and leaves data-editor-revision unchanged', async () => {
    const source = createSampleDocuments()[0]!
    const { putCount, mock } = singleSessionFetch(source)
    vi.mocked(fetch).mockImplementation(mock)

    const host = await renderApp()
    await waitForExpectation(() => {
      expect(host.querySelector('.session-button.active')).toBeTruthy()
    })

    const shell = getDemoShell(host)
    const revisionBefore = shell.getAttribute('data-editor-revision')

    // Switch back and forth with no editing in progress.
    await act(async () => {
      getTab(host, 'Vue 3').click()
    })
    await act(async () => {
      getTab(host, 'React').click()
    })
    // Settle any debounced timers.
    await act(async () => {
      await new Promise((resolve) => window.setTimeout(resolve, 2200))
    })

    expect(putCount()).toBe(0)
    const revisionAfter = shell.getAttribute('data-editor-revision')
    expect(revisionAfter).toBe(revisionBefore)
  })

  it('does not schedule a save on viewport-only changes', async () => {
    const source = createSampleDocuments()[0]!
    const { putCount, mock } = singleSessionFetch(source)
    vi.mocked(fetch).mockImplementation(mock)

    const host = await renderApp()
    await waitForExpectation(() => {
      expect(host.querySelector('.session-button.active')).toBeTruthy()
    })

    // Viewport-only changes (zoom) update editor state and notify
    // subscribers, but never increment the document version, so they must
    // not schedule a D1 save.
    await act(async () => {
      getButton(host, 'Zoom in').click()
    })
    await act(async () => {
      getButton(host, 'Zoom out').click()
    })
    await act(async () => {
      getButton(host, 'Zoom in').click()
    })

    // Settle any debounced timers.
    await act(async () => {
      await new Promise((resolve) => window.setTimeout(resolve, 2200))
    })

    expect(putCount()).toBe(0)
  })
})
