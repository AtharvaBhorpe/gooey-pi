// @vitest-environment jsdom

import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/components/MermaidDiagram', () => ({
  MermaidDiagram: ({ definition }: { definition: string }) =>
    createElement('div', { 'data-testid': 'mermaid-rendered' }, definition),
}))

import { MarkdownText, STREAMING_PARSE_INTERVAL_MS } from '../../src/components/MarkdownText'

describe('streaming Markdown rendering', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(1_000)
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.useRealTimers()
    delete globalThis.IS_REACT_ACT_ENVIRONMENT
  })

  it('holds punctuation in the pending snapshot instead of rendering it as a separate block', () => {
    const render = (text: string) => act(() => root.render(createElement(MarkdownText, { text, streaming: true })))

    render('Let me do some web searches')
    render('Let me do some web searches|')
    render('Let me do some web searches|.')

    expect(container.textContent).toBe('Let me do some web searches|')
    expect(container.querySelectorAll('.prose > p')).toHaveLength(1)
    expect(container.querySelector('.prose-stream-tail')).toBeNull()

    act(() => vi.advanceTimersByTime(STREAMING_PARSE_INTERVAL_MS))

    expect(container.textContent).toBe('Let me do some web searches|.')
    expect(container.querySelectorAll('.prose > p')).toHaveLength(1)
  })

  it('renders Mermaid only after a streaming fence closes', async () => {
    const render = (text: string) =>
      act(() => root.render(createElement(MarkdownText, { text, streaming: true })))

    await render('```mermaid\ngraph TD\n  A --> B')
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100)
    })

    expect(container.querySelector('pre code.language-mermaid')).not.toBeNull()
    expect(container.querySelector('[data-testid="mermaid-rendered"]')).toBeNull()

    await render('```mermaid\ngraph TD\n  A --> B\n```')
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100)
    })

    expect(container.querySelector('[data-testid="mermaid-rendered"]')?.textContent).toContain(
      'A --> B',
    )
    expect(container.querySelector('pre code.language-mermaid')).toBeNull()
  })
})
