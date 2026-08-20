import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { isClosedMermaidFence, MarkdownText } from '../../src/components/MarkdownText'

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

  it('keeps unmatched math delimiters readable as text', () => {
    const html = renderToStaticMarkup(createElement(MarkdownText, {
      text: 'Incomplete inline math $E = mc^2 and normal **Markdown**.',
    }))

    expect(html).toContain('$E = mc^2')
    expect(html).toContain('<strong>Markdown</strong>')
    expect(html).not.toContain('class="katex"')
  })

  it('requires a matching closing Mermaid fence', () => {
    const closed = '```mermaid\ngraph TD\n  A --> B\n```'
    const open = '```mermaid\ngraph TD\n  A --> B'
    const longer = '````mermaid\ngraph TD\n  A --> B\n````\n'
    const tilde = '~~~mermaid\ngraph TD\n  A --> B\n~~~'

    expect(
      isClosedMermaidFence(closed, {
        start: { offset: 0 },
        end: { offset: closed.length },
      }),
    ).toBe(true)
    expect(
      isClosedMermaidFence(open, {
        start: { offset: 0 },
        end: { offset: open.length },
      }),
    ).toBe(false)
    expect(
      isClosedMermaidFence(longer, {
        start: { offset: 0 },
        end: { offset: longer.length },
      }),
    ).toBe(true)
    expect(
      isClosedMermaidFence(tilde, {
        start: { offset: 0 },
        end: { offset: tilde.length },
      }),
    ).toBe(true)
  })

  it('accepts valid Mermaid fence padding and rejects invalid closing fences', () => {
    const indented = '   ```mermaid\ngraph TD\n  A --> B\n   ```   \n'
    const tooIndented = '    ```mermaid\ngraph TD\n  A --> B\n    ```'
    const mismatchedMarker = '~~~mermaid\ngraph TD\n  A --> B\n```'

    expect(
      isClosedMermaidFence(indented, {
        start: { offset: 0 },
        end: { offset: indented.length },
      }),
    ).toBe(true)
    expect(
      isClosedMermaidFence(tooIndented, {
        start: { offset: 0 },
        end: { offset: tooIndented.length },
      }),
    ).toBe(false)
    expect(
      isClosedMermaidFence(mismatchedMarker, {
        start: { offset: 0 },
        end: { offset: mismatchedMarker.length },
      }),
    ).toBe(false)
  })

  it('routes only closed Mermaid fences to the diagram component', () => {
    const closedHtml = renderToStaticMarkup(
      createElement(MarkdownText, {
        text: '```mermaid\ngraph TD\n  A --> B\n```',
      }),
    )
    const openHtml = renderToStaticMarkup(
      createElement(MarkdownText, {
        text: '```mermaid\ngraph TD\n  A --> B',
      }),
    )

    expect(closedHtml).toContain('class="mermaid-diagram')
    expect(closedHtml).not.toContain('<pre><div')
    expect(openHtml).toContain('<pre><code class="language-mermaid"')
    expect(openHtml).not.toContain('class="mermaid-diagram')
  })

  it('leaves ordinary code fences untouched when Mermaid is present nearby', () => {
    const html = renderToStaticMarkup(
      createElement(MarkdownText, {
        text: '```mermaid\ngraph TD\n  A --> B\n```\n\n```ts\nconst x = 1\n```',
      }),
    )

    expect(html).toContain('class="mermaid-diagram')
    expect(html).toContain('<pre><code class="language-ts">')
    expect(html).toContain('const x = 1')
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
