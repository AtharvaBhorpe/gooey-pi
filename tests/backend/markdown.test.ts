import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { MarkdownText } from '../../src/components/MarkdownText'

describe('chat Markdown rendering', () => {
  it('renders common Markdown structures instead of exposing their markers', () => {
    const html = renderToStaticMarkup(createElement(MarkdownText, {
      text: '## Result\n\n**Done** with `code`.\n\n- one\n- two\n\n```ts\nconst ok = true\n```\n\n| A | B |\n| - | - |\n| 1 | 2 |',
    }))

    expect(html).toContain('<h2>Result</h2>')
    expect(html).toContain('<strong>Done</strong>')
    expect(html).toContain('<ul>')
    expect(html).toContain('<pre><code class="language-ts">')
    expect(html).toContain('<table>')
  })

  it('renders inline and display math with accessible MathML', () => {
    const html = renderToStaticMarkup(
      createElement(MarkdownText, {
        text: 'Inline $E = mc^2$.\n\n$$\n\\int_0^1 x^2 \\, dx\n$$',
      }),
    )

    expect(html).toContain('class="katex"')
    expect(html).toContain('class="katex-mathml"')
    expect(html).toContain('class="katex-display"')
    expect(html).toContain('<math')
  })

  it('does not enable raw HTML or remote image loading', () => {
    const html = renderToStaticMarkup(createElement(MarkdownText, {
      text: '<script>bad()</script>\n\n![tracking](https://example.com/pixel.png)',
    }))

    expect(html).not.toContain('<script>')
    expect(html).not.toContain('<img')
    expect(html).toContain('[Image: tracking]')

    const relative = renderToStaticMarkup(createElement(MarkdownText, { text: '[App](src/App.tsx)' }))
    expect(relative).not.toContain('<a')
    expect(relative).toContain('markdown-link-unsupported')
  })
})
