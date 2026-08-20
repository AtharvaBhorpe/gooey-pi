// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MermaidDiagram } from '../../src/components/MermaidDiagram'

const mermaidMock = vi.hoisted(() => ({
  initialize: vi.fn(),
  render: vi.fn(),
}))

vi.mock('mermaid', () => ({ default: mermaidMock }))

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

describe('MermaidDiagram', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)
    mermaidMock.initialize.mockClear()
    mermaidMock.render.mockReset()
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  it('keeps source visible until strict Mermaid returns SVG', async () => {
    const result = deferred<{ svg: string }>()
    mermaidMock.render.mockReturnValue(result.promise)

    await act(async () => {
      root.render(createElement(MermaidDiagram, { definition: 'graph TD\nA --> B' }))
    })

    expect(container.querySelector('code')?.textContent).toContain('A --> B')
    expect(mermaidMock.initialize).toHaveBeenCalledWith(
      expect.objectContaining({
        startOnLoad: false,
        securityLevel: 'strict',
        theme: 'neutral',
        flowchart: { htmlLabels: false },
      }),
    )

    await act(async () => {
      result.resolve({ svg: '<svg data-test="diagram"></svg>' })
      await result.promise
    })

    expect(container.querySelector('.mermaid-diagram__svg svg')).not.toBeNull()
    expect(container.querySelector('code')).toBeNull()
  })

  it('shows escaped source when rendering fails', async () => {
    mermaidMock.render.mockRejectedValue(new Error('invalid diagram'))

    await act(async () => {
      root.render(createElement(MermaidDiagram, { definition: 'not a diagram' }))
    })

    expect(container.querySelector('.mermaid-diagram__error')?.textContent).toBe(
      'Diagram could not be rendered.',
    )
    expect(container.querySelector('code')?.textContent).toBe('not a diagram')
  })

  it('ignores stale SVG results after the definition changes', async () => {
    const first = deferred<{ svg: string }>()
    const second = deferred<{ svg: string }>()
    mermaidMock.render
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)

    await act(async () => {
      root.render(createElement(MermaidDiagram, { definition: 'graph TD\nA --> B' }))
    })
    await act(async () => {
      root.render(createElement(MermaidDiagram, { definition: 'graph TD\nA --> C' }))
    })

    await act(async () => {
      first.resolve({ svg: '<svg data-result="stale"></svg>' })
      await first.promise
    })
    expect(container.querySelector('[data-result="stale"]')).toBeNull()

    await act(async () => {
      second.resolve({ svg: '<svg data-result="current"></svg>' })
      await second.promise
    })
    expect(container.querySelector('[data-result="current"]')).not.toBeNull()
  })

  it('falls back to source when Mermaid returns invalid SVG markup', async () => {
    mermaidMock.render.mockResolvedValue({ svg: '<div>not svg</div>' })

    await act(async () => {
      root.render(createElement(MermaidDiagram, { definition: 'graph TD\nA --> B' }))
    })

    expect(container.querySelector('.mermaid-diagram__error')?.textContent).toBe(
      'Diagram could not be rendered.',
    )
    expect(container.querySelector('code')?.textContent).toContain('A --> B')
    expect(container.querySelector('.mermaid-diagram__svg svg')).toBeNull()
  })
})
