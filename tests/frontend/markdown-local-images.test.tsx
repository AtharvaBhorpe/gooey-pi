// @vitest-environment jsdom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { MarkdownText } from '../../src/components/MarkdownText'
import type { PrimeWorkApi } from '../../src/types/api'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: Root
let resolveMarkdownImage: Mock

beforeEach(() => {
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  resolveMarkdownImage = vi.fn(async () => ({ ok: true, dataUrl: 'data:image/png;base64,iVBORw0KGgo=', mimeType: 'image/png' }))
  vi.stubGlobal('prime', { app: { resolveMarkdownImage } } as unknown as PrimeWorkApi)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

async function render(text: string) {
  await act(async () => {
    root.render(<MarkdownText text={text} imageContext={{ projectRoot: '/workspace', harness: 'omp' }} />)
  })
}

describe('MarkdownText local images', () => {
  it('renders authorized local images as contained previews', async () => {
    await render('![diagram](docs/diagram.png)')
    await act(async () => {})

    const image = container.querySelector('img.markdown-image') as HTMLImageElement
    expect(resolveMarkdownImage).toHaveBeenCalledWith({ projectRoot: '/workspace', source: 'docs/diagram.png', harness: 'omp' })
    expect(image.src).toBe('data:image/png;base64,iVBORw0KGgo=')
    expect(image.alt).toBe('diagram')
  })

  it('keeps remote, data, absolute, and failed local images as placeholders', async () => {
    resolveMarkdownImage.mockResolvedValue({ ok: false, reason: 'unsupported image type' })
    await render('![remote](https://example.test/a.png) ![data](data:image/png;base64,abc) ![absolute](/etc/passwd) ![local](docs/bad.txt)')
    await act(async () => {})

    expect(container.querySelector('img')).toBeNull()
    expect(container.textContent).toContain('[Image: remote]')
    expect(container.textContent).toContain('[Image: data]')
    expect(container.textContent).toContain('[Image: absolute]')
    expect(container.textContent).toContain('[Image: local]')
    expect(resolveMarkdownImage).toHaveBeenCalledTimes(1)
    expect(resolveMarkdownImage).toHaveBeenCalledWith({ projectRoot: '/workspace', source: 'docs/bad.txt', harness: 'omp' })
  })
})
