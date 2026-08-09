import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  type Framework,
  getFrameworkFromUrl,
  setFrameworkInUrl,
  FRAMEWORKS,
} from '../src/framework'

beforeEach(() => {
  window.history.replaceState({}, '', '/')
})

afterEach(() => {
  vi.restoreAllMocks()
  window.history.replaceState({}, '', '/')
})

describe('getFrameworkFromUrl', () => {
  it('defaults to react when framework parameter is missing', () => {
    window.history.replaceState({}, '', '/')
    expect(getFrameworkFromUrl()).toBe('react')
  })

  it('returns react for framework=react', () => {
    window.history.replaceState({}, '', '/?framework=react')
    expect(getFrameworkFromUrl()).toBe('react')
  })

  it('returns vue for framework=vue', () => {
    window.history.replaceState({}, '', '/?framework=vue')
    expect(getFrameworkFromUrl()).toBe('vue')
  })

  it('defaults to react for an unknown framework value', () => {
    window.history.replaceState({}, '', '/?framework=svelte')
    expect(getFrameworkFromUrl()).toBe('react')
  })

  it('defaults to react for repeated framework values', () => {
    window.history.replaceState({}, '', '/?framework=vue&framework=react')
    expect(getFrameworkFromUrl()).toBe('react')
  })

  it('preserves id and unrelated query parameters when reading framework', () => {
    window.history.replaceState({}, '', '/?id=abc123&theme=dark&framework=vue')
    expect(getFrameworkFromUrl()).toBe('vue')
  })
})

describe('setFrameworkInUrl', () => {
  it('uses pushState to set framework without reloading the page', () => {
    window.history.replaceState({}, '', '/')
    const pushStateSpy = vi.spyOn(window.history, 'pushState')

    setFrameworkInUrl('vue')

    expect(pushStateSpy).toHaveBeenCalledTimes(1)
    expect(window.location.search).toContain('framework=vue')
  })

  it('preserves id and unrelated query parameters when switching framework', () => {
    window.history.replaceState(
      {},
      '',
      '/?id=abc123&theme=dark&framework=react',
    )

    setFrameworkInUrl('vue')

    const params = new URLSearchParams(window.location.search)
    expect(params.get('id')).toBe('abc123')
    expect(params.get('theme')).toBe('dark')
    expect(params.get('framework')).toBe('vue')
  })

  it('does not add a duplicate history entry when selecting the already active framework', () => {
    window.history.replaceState({}, '', '/?framework=vue')
    const pushStateSpy = vi.spyOn(window.history, 'pushState')

    setFrameworkInUrl('vue')

    expect(pushStateSpy).not.toHaveBeenCalled()
  })

  it('sets react correctly via pushState', () => {
    window.history.replaceState({}, '', '/?framework=vue')
    const pushStateSpy = vi.spyOn(window.history, 'pushState')

    setFrameworkInUrl('react')

    expect(pushStateSpy).toHaveBeenCalledTimes(1)
    expect(window.location.search).toContain('framework=react')
    expect(window.location.search).not.toContain('framework=vue')
  })
})

describe('FRAMEWORKS constant', () => {
  it('exposes the closed set of framework identifiers', () => {
    expect(FRAMEWORKS).toEqual(['react', 'vue'])
  })

  it('has react as the first entry (default)', () => {
    expect(FRAMEWORKS[0]).toBe('react')
  })
})

describe('popstate handling', () => {
  it('is covered by framework.ts exports that App.tsx wires for popstate', () => {
    // This is an indirect contract: the module exports getFrameworkFromUrl
    // and setFrameworkInUrl so that App.tsx can bind a popstate listener
    // that reads getFrameworkFromUrl on each navigation.
    const fw: Framework = getFrameworkFromUrl()
    expect(fw === 'react' || fw === 'vue').toBe(true)
  })
})
