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

// ---------------------------------------------------------------------------
// Framework-dependent developer content configuration
// ---------------------------------------------------------------------------

export interface FrameworkConfig {
  /** Developer panel h1 heading. */
  heading: string
  /** npm install command shown and copied to clipboard. */
  installCommand: string
  /** External package link label. */
  packageLinkLabel: string
  /** External package URL. */
  packageUrl: string
  /** Example disclosure toggle — show label. */
  exampleShowLabel: string
  /** Example disclosure toggle — hide label. */
  exampleHideLabel: string
  /** Example source code shown in the disclosure panel. */
  exampleSource: string
}

const REACT_EXAMPLE = `import { useState } from 'react'
import { createDoc, MindmapEditor } from '@mindmaplib/core'
import { Mindmap } from '@mindmaplib/react'
import '@mindmaplib/react/styles.css'

export default function App() {
  const [editor] = useState(() => new MindmapEditor(createDoc('My mind map')))

  return (
    <div style={{ height: '600px' }}>
      <Mindmap editor={editor} />
    </div>
  )
}`

const VUE_EXAMPLE = `<script setup lang="ts">
import { shallowRef } from 'vue'
import { createDoc, MindmapEditor } from '@mindmaplib/core'
import { Mindmap } from '@mindmaplib/vue'
import '@mindmaplib/vue/styles.css'

const editor = shallowRef(new MindmapEditor(createDoc('My mind map')))
</script>

<template>
  <div style="height: '600px'">
    <Mindmap :editor="editor" />
  </div>
</template>`

export const FRAMEWORK_CONFIGS: Record<Framework, FrameworkConfig> = {
  react: {
    heading: 'Embeddable rich-text mind maps for React',
    installCommand: 'npm install @mindmaplib/core @mindmaplib/react',
    packageLinkLabel: 'View React package',
    packageUrl: 'https://www.npmjs.com/package/@mindmaplib/react',
    exampleShowLabel: 'View React example',
    exampleHideLabel: 'Hide React example',
    exampleSource: REACT_EXAMPLE,
  },
  vue: {
    heading: 'Embeddable rich-text mind maps for Vue 3',
    installCommand: 'npm install @mindmaplib/core @mindmaplib/vue',
    packageLinkLabel: 'View Vue package',
    packageUrl: 'https://www.npmjs.com/package/@mindmaplib/vue',
    exampleShowLabel: 'View Vue example',
    exampleHideLabel: 'Hide Vue example',
    exampleSource: VUE_EXAMPLE,
  },
}

export function getFrameworkConfig(framework: Framework): FrameworkConfig {
  return FRAMEWORK_CONFIGS[framework]
}
