import { describe, it, expect } from 'vitest'
import { textExcerpt, fullPlainText } from '../src/content.js'
import { normalizeContent } from '@mindmaplib/core'
import type { NodeContent } from '@mindmaplib/core'

const p = (text: string): NodeContent =>
  normalizeContent({
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
  })

const h1 = (text: string): NodeContent =>
  normalizeContent({
    type: 'doc',
    content: [
      {
        type: 'heading',
        attrs: { level: 1 },
        content: [{ type: 'text', text }],
      },
    ],
  })

describe('textExcerpt', () => {
  it('extracts text from a paragraph', () => {
    expect(textExcerpt(p('Hello world'))).toBe('Hello world')
  })

  it('extracts text from a heading', () => {
    expect(textExcerpt(h1('Title'))).toBe('Title')
  })

  it('truncates long text with ellipsis', () => {
    const long = 'A'.repeat(100)
    const result = textExcerpt(p(long))
    expect(result.length).toBeLessThanOrEqual(81) // 80 + ellipsis
    expect(result.endsWith('\u2026')).toBe(true)
  })

  it('respects custom maxLength', () => {
    expect(textExcerpt(p('Hello world'), 5)).toBe('Hello\u2026')
  })

  it('returns (empty) for content with no text', () => {
    const empty = normalizeContent({ type: 'doc', content: [] })
    expect(textExcerpt(empty)).toBe('(empty)')
  })
})

describe('fullPlainText', () => {
  it('extracts all text from all blocks', () => {
    const content = normalizeContent({
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'First' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Second' }] },
      ],
    })
    expect(fullPlainText(content)).toBe('First Second')
  })

  it('does not truncate', () => {
    const long = 'A'.repeat(200)
    expect(fullPlainText(p(long))).toBe(long)
  })

  it('returns empty string for empty content', () => {
    const empty = normalizeContent({ type: 'doc', content: [] })
    expect(fullPlainText(empty)).toBe('')
  })

  it('extracts text from list items', () => {
    const content = normalizeContent({
      type: 'doc',
      content: [
        {
          type: 'bulletList',
          content: [
            {
              type: 'listItem',
              content: [
                {
                  type: 'paragraph',
                  content: [{ type: 'text', text: 'Item 1' }],
                },
              ],
            },
            {
              type: 'listItem',
              content: [
                {
                  type: 'paragraph',
                  content: [{ type: 'text', text: 'Item 2' }],
                },
              ],
            },
          ],
        },
      ],
    })
    expect(fullPlainText(content)).toBe('Item 1 Item 2')
  })
})
