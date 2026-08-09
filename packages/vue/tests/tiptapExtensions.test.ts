import { describe, it, expect } from 'vitest'
import { DEFAULT_TIPTAP_EXTENSIONS } from '../src/tiptapExtensions.js'

describe('DEFAULT_TIPTAP_EXTENSIONS', () => {
  it('is an array of extensions', () => {
    expect(Array.isArray(DEFAULT_TIPTAP_EXTENSIONS)).toBe(true)
    expect(DEFAULT_TIPTAP_EXTENSIONS.length).toBeGreaterThan(0)
  })

  it('contains StarterKit', () => {
    const hasStarterKit = DEFAULT_TIPTAP_EXTENSIONS.some(
      (ext) => ext.name === 'starterKit',
    )
    expect(hasStarterKit).toBe(true)
  })

  it('contains exactly one Link extension', () => {
    const linkExts = DEFAULT_TIPTAP_EXTENSIONS.filter(
      (ext) => ext.name === 'link',
    )
    expect(linkExts.length).toBe(1)
  })

  it('configures Link with openOnClick: false', () => {
    const linkExt = DEFAULT_TIPTAP_EXTENSIONS.find((ext) => ext.name === 'link')
    expect(linkExt).toBeDefined()
    expect(linkExt?.options.openOnClick).toBe(false)
  })
})
