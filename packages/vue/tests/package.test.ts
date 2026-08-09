import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const repoRoot = resolve(import.meta.dirname, '../../..')

function readManifest(): Record<string, unknown> {
  return JSON.parse(
    readFileSync(resolve(repoRoot, 'packages/vue/package.json'), 'utf8'),
  )
}

describe('@mindmaplib/vue package metadata', () => {
  it('declares the correct name and initial version', () => {
    const manifest = readManifest()
    expect(manifest['name']).toBe('@mindmaplib/vue')
    expect(manifest['version']).toBe('0.0.0')
  })

  it('declares ESM exports with root and styles.css subpaths', () => {
    const manifest = readManifest()
    const exports = manifest['exports'] as Record<string, unknown>
    expect(exports['.']).toEqual({
      types: './dist/index.d.ts',
      import: './dist/index.js',
    })
    expect(exports['./styles.css']).toBe('./dist/styles.css')
  })

  it('main, module, and types all point to dist', () => {
    const manifest = readManifest()
    expect(manifest['main']).toBe('./dist/index.js')
    expect(manifest['module']).toBe('./dist/index.js')
    expect(manifest['types']).toBe('./dist/index.d.ts')
  })

  it('publishes only dist, README, and LICENSE', () => {
    const manifest = readManifest()
    expect((manifest['files'] as string[]).sort()).toEqual([
      'LICENSE',
      'README.md',
      'dist',
    ])
  })

  it('declares styles.css as a side effect', () => {
    const manifest = readManifest()
    expect(manifest['sideEffects']).toEqual(['./dist/styles.css'])
  })

  it('requires Vue 3.5+ as a peer dependency', () => {
    const manifest = readManifest()
    const peers = manifest['peerDependencies'] as Record<string, string>
    expect(peers['vue']).toBe('^3.5.0')
  })

  it('requires @mindmaplib/core as a caret peer dependency', () => {
    const manifest = readManifest()
    const peers = manifest['peerDependencies'] as Record<string, string>
    expect(peers['@mindmaplib/core']).toBe('^0.1.0')
  })

  it('uses workspace:* for @mindmaplib/core in devDependencies', () => {
    const manifest = readManifest()
    const devDeps = manifest['devDependencies'] as Record<string, string>
    expect(devDeps['@mindmaplib/core']).toBe('workspace:*')
  })

  it('does not include @mindmaplib/core in runtime dependencies', () => {
    const manifest = readManifest()
    const deps = manifest['dependencies'] as Record<string, string>
    expect(deps['@mindmaplib/core']).toBeUndefined()
  })

  it('declares public access and provenance', () => {
    const manifest = readManifest()
    expect(manifest['publishConfig']).toEqual({
      access: 'public',
      provenance: true,
    })
  })

  it('identifies its source, support, and repository', () => {
    const manifest = readManifest()
    expect(manifest['repository']).toEqual({
      type: 'git',
      url: 'git+https://github.com/AndrewArto/mindmaplib.git',
      directory: 'packages/vue',
    })
    expect(manifest['homepage']).toBe(
      'https://github.com/AndrewArto/mindmaplib/tree/main/packages/vue#readme',
    )
    expect(manifest['bugs']).toEqual({
      url: 'https://github.com/AndrewArto/mindmaplib/issues',
    })
  })

  it('has a README and LICENSE file', () => {
    expect(() =>
      readFileSync(resolve(repoRoot, 'packages/vue/README.md')),
    ).not.toThrow()
    expect(() =>
      readFileSync(resolve(repoRoot, 'packages/vue/LICENSE')),
    ).not.toThrow()
  })
})

describe('@mindmaplib/vue public API exports', () => {
  it('exports all required symbols from the entry point', async () => {
    const mod = await import('../src/index.js')
    // Components
    expect(mod.Mindmap).toBeDefined()
    expect(mod.CanvasView).toBeDefined()
    expect(mod.NodeView).toBeDefined()
    expect(mod.EdgeView).toBeDefined()
    expect(mod.OutlineView).toBeDefined()
    // Composables
    expect(mod.useEditor).toBeDefined()
    expect(mod.useKeyboard).toBeDefined()
    expect(mod.useNodeMeasures).toBeDefined()
    // Utilities
    expect(mod.sanitizeMindmapHtml).toBeDefined()
    expect(mod.textExcerpt).toBeDefined()
    expect(mod.fullPlainText).toBeDefined()
  })
})
