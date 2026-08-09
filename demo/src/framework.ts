// Framework URL state module — manages the framework=react|vue query parameter.
// React is the default. Invalid or repeated values safely fall back to React.
// URL mutation preserves existing id and unrelated query parameters.

export type Framework = 'react' | 'vue'

export const FRAMEWORKS: readonly Framework[] = ['react', 'vue'] as const

const DEFAULT_FRAMEWORK: Framework = 'react'

const VALID_FRAMEWORKS = new Set<string>(FRAMEWORKS)

/**
 * Read the current framework from the URL query string.
 * Returns 'react' (default) for missing, invalid, or repeated values.
 */
export function getFrameworkFromUrl(): Framework {
  const params = new URLSearchParams(window.location.search)
  const values = params.getAll('framework')

  // Repeated values are ambiguous; default to React.
  if (values.length !== 1) return DEFAULT_FRAMEWORK

  const value = values[0]!
  if (VALID_FRAMEWORKS.has(value)) return value as Framework
  return DEFAULT_FRAMEWORK
}

/**
 * Set the framework in the URL via pushState, preserving other query params.
 * Does nothing if the requested framework is already active.
 * Never reloads the page.
 */
export function setFrameworkInUrl(framework: Framework): void {
  if (getFrameworkFromUrl() === framework) return

  const url = new URL(window.location.href)
  url.searchParams.set('framework', framework)
  window.history.pushState({}, '', url)
}
