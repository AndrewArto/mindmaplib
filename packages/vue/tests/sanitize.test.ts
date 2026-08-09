import { describe, it, expect } from 'vitest'
import { sanitizeMindmapHtml } from '../src/sanitize.js'

describe('sanitizeMindmapHtml', () => {
  it('allows basic formatting tags', () => {
    const html = '<p>Hello <strong>world</strong></p>'
    expect(sanitizeMindmapHtml(html)).toContain('<strong>world</strong>')
  })

  it('strips script tags', () => {
    const html = '<p>safe</p><script>alert(1)</scr' + 'ipt>'
    const result = sanitizeMindmapHtml(html)
    expect(result).not.toContain('script')
    expect(result).not.toContain('alert')
  })

  it('strips event handler attributes', () => {
    const html = '<p onclick="alert(1)">text</p>'
    const result = sanitizeMindmapHtml(html)
    expect(result).not.toContain('onclick')
  })

  it('strips style attributes', () => {
    const html = '<p style="color:red">text</p>'
    const result = sanitizeMindmapHtml(html)
    expect(result).not.toContain('style')
  })

  it('strips class and id attributes', () => {
    const html = '<p class="evil" id="x">text</p>'
    const result = sanitizeMindmapHtml(html)
    expect(result).not.toContain('class')
    expect(result).not.toContain('id=')
  })

  it('allows http href on anchor tags', () => {
    const html = '<a href="https://example.com">link</a>'
    const result = sanitizeMindmapHtml(html)
    expect(result).toContain('href="https://example.com"')
  })

  it('strips javascript: URLs', () => {
    const html = '<a href="javascript:alert(1)">link</a>'
    const result = sanitizeMindmapHtml(html)
    expect(result).not.toContain('javascript:')
  })

  it('strips data: URLs', () => {
    const html = '<a href="data:text/html,<script>alert(1)</scr' + 'ipt>">x</a>'
    const result = sanitizeMindmapHtml(html)
    expect(result).not.toContain('data:')
  })

  it('allows mailto: URLs', () => {
    const html = '<a href="mailto:test@example.com">email</a>'
    const result = sanitizeMindmapHtml(html)
    expect(result).toContain('mailto:test@example.com')
  })

  it('strips non-allowed tags like div, span, img', () => {
    const html = '<div><span>text</span><img src="x"></div>'
    const result = sanitizeMindmapHtml(html)
    expect(result).not.toContain('<div')
    expect(result).not.toContain('<span')
    expect(result).not.toContain('<img')
  })
})
