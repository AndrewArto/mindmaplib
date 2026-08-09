import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'

const repoRoot = resolve(import.meta.dirname, '../../..')

describe('Vue package boundary rules', () => {
  it('does not import from @mindmaplib/react', () => {
    const vueSrcDir = resolve(repoRoot, 'packages/vue/src')
    const files = readdirSync(vueSrcDir, { recursive: true }).filter(
      (f) => f.toString().endsWith('.ts') || f.toString().endsWith('.tsx'),
    )

    for (const file of files) {
      const content = readFileSync(resolve(vueSrcDir, file.toString()), 'utf8')
      expect(content).not.toContain('@mindmaplib/react')
    }
  })

  it('does not import from demo', () => {
    const vueSrcDir = resolve(repoRoot, 'packages/vue/src')
    const files = readdirSync(vueSrcDir, { recursive: true }).filter(
      (f) => f.toString().endsWith('.ts') || f.toString().endsWith('.tsx'),
    )

    for (const file of files) {
      const content = readFileSync(resolve(vueSrcDir, file.toString()), 'utf8')
      // Should not reference demo paths
      expect(content).not.toMatch(/from\s+['"].*demo\//)
    }
  })

  it('does not use any in production source files', () => {
    const vueSrcDir = resolve(repoRoot, 'packages/vue/src')
    const files = readdirSync(vueSrcDir, { recursive: true }).filter(
      (f) => f.toString().endsWith('.ts') || f.toString().endsWith('.tsx'),
    )

    for (const file of files) {
      const content = readFileSync(resolve(vueSrcDir, file.toString()), 'utf8')
      // Check for explicit any usage (not in comments)
      const lines = content.split('\n')
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i]
        // Skip comment lines
        if (line.trim().startsWith('//') || line.trim().startsWith('*')) {
          continue
        }
        expect(line).not.toMatch(/:\s*any\b/)
        expect(line).not.toMatch(/as\s+any\b/)
        expect(line).not.toMatch(/<any>/)
      }
    }
  })

  it('uses @mindmaplib/core only through public exports', () => {
    const vueSrcDir = resolve(repoRoot, 'packages/vue/src')
    const files = readdirSync(vueSrcDir, { recursive: true }).filter(
      (f) => f.toString().endsWith('.ts') || f.toString().endsWith('.tsx'),
    )

    for (const file of files) {
      const content = readFileSync(resolve(vueSrcDir, file.toString()), 'utf8')
      // Should import from '@mindmaplib/core' not '@mindmaplib/core/src/...'
      const imports = content.matchAll(
        /from\s+['"](@mindmaplib\/core[^'"]*)['"]/g,
      )
      for (const match of imports) {
        const importPath = match[1]
        // Must be exactly '@mindmaplib/core' (no subpath)
        expect(importPath).toBe('@mindmaplib/core')
      }
    }
  })

  it('owns its own CSS without importing from react', () => {
    const vueStylesPath = resolve(
      repoRoot,
      'packages/vue/src/styles/styles.css',
    )
    const content = readFileSync(vueStylesPath, 'utf8')
    expect(content).not.toContain('@mindmaplib/react')
    expect(content).toContain('mml-container')
    expect(content).toContain('mml-canvas')
  })
})
