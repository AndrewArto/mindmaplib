import { describe, expect, it } from 'vitest'
import { getFrameworkConfig, FRAMEWORK_CONFIGS } from '../src/framework'

describe('framework-dependent developer content', () => {
  describe('React config', () => {
    const config = getFrameworkConfig('react')

    it('uses the React heading', () => {
      expect(config.heading).toBe('Embeddable rich-text mind maps for React')
    })

    it('uses the React install command', () => {
      expect(config.installCommand).toBe(
        'npm install @mindmaplib/core @mindmaplib/react',
      )
    })

    it('uses the React package link label', () => {
      expect(config.packageLinkLabel).toBe('View React package')
    })

    it('uses the React package URL', () => {
      expect(config.packageUrl).toBe(
        'https://www.npmjs.com/package/@mindmaplib/react',
      )
    })

    it('uses the React example toggle labels', () => {
      expect(config.exampleShowLabel).toBe('View React example')
      expect(config.exampleHideLabel).toBe('Hide React example')
    })

    it('uses a stable editor in the React example', () => {
      expect(config.exampleSource).toContain(
        'useState(() => new MindmapEditor(',
      )
      expect(config.exampleSource).toContain(
        "import { Mindmap } from '@mindmaplib/react'",
      )
      expect(config.exampleSource).toContain(
        "import '@mindmaplib/react/styles.css'",
      )
      expect(config.exampleSource).toContain("style={{ height: '600px' }}")
    })
  })

  describe('Vue config', () => {
    const config = getFrameworkConfig('vue')

    it('uses the Vue 3 heading', () => {
      expect(config.heading).toBe('Embeddable rich-text mind maps for Vue 3')
    })

    it('uses the Vue install command', () => {
      expect(config.installCommand).toBe(
        'npm install @mindmaplib/core @mindmaplib/vue',
      )
    })

    it('uses the Vue package link label', () => {
      expect(config.packageLinkLabel).toBe('View Vue package')
    })

    it('uses the Vue package URL', () => {
      expect(config.packageUrl).toBe(
        'https://www.npmjs.com/package/@mindmaplib/vue',
      )
    })

    it('uses the Vue example toggle labels', () => {
      expect(config.exampleShowLabel).toBe('View Vue example')
      expect(config.exampleHideLabel).toBe('Hide Vue example')
    })

    it('uses Vue 3 <script setup lang="ts"> in the example', () => {
      expect(config.exampleSource).toContain('<script setup lang="ts">')
      expect(config.exampleSource).toContain(
        "import { Mindmap } from '@mindmaplib/vue'",
      )
      expect(config.exampleSource).toContain(
        "import '@mindmaplib/vue/styles.css'",
      )
    })

    it('creates one stable MindmapEditor in the Vue example', () => {
      expect(config.exampleSource).toContain('new MindmapEditor(')
      expect(config.exampleSource).toContain('shallowRef')
    })

    it('gives the host a valid explicit height in the Vue example', () => {
      // Vue templates use plain HTML inline styles, not JS object syntax.
      // Quoting the value as height: '600px' is invalid CSS inside style=.
      expect(config.exampleSource).toContain('<div style="height: 600px">')
    })
  })

  describe('config identity', () => {
    it('returns the same object reference for repeated calls', () => {
      expect(getFrameworkConfig('react')).toBe(getFrameworkConfig('react'))
      expect(getFrameworkConfig('vue')).toBe(getFrameworkConfig('vue'))
    })

    it('exposes FRAMEWORK_CONFIGS with both frameworks', () => {
      expect(Object.keys(FRAMEWORK_CONFIGS).sort()).toEqual(['react', 'vue'])
    })
  })
})
