import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { inspectImage, resolveLocalMarkdownImage } from '../../electron/main/local-markdown-images'
import { isPathWithin } from '../../electron/main/validation'
import type { HarnessId } from '../../src/types/api'

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')
const gif = Buffer.from('R0lGODdhAQABAPAAAP///wAAACH5BAAAAAAALAAAAAABAAEAAAICRAEAOw==', 'base64')
const webp = Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA', 'base64')
const jpeg = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAVEAEBAAAAAAAAAAAAAAAAAAAAAf/aAAwDAQACEAMQAAAByA//xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAEFAqf/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAEDAQE/ASP/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAECAQE/ASP/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAY/Al//xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAE/IV//2gAMAwEAAgADAAAAEP/EFBQRAQAAAAAAAAAAAAAAAAAAABD/2gAIAQMBAT8QH//EFBQRAQAAAAAAAAAAAAAAAAAAABD/2gAIAQIBAT8QH//EFBABAQAAAAAAAAAAAAAAAAAAABD/2gAIAQEAAT8QH//Z', 'base64')

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'gooey-md-image-'))
  await mkdir(join(root, 'docs'))
  await writeFile(join(root, 'docs', 'image.png'), png)
  await writeFile(join(root, 'docs', 'image.gif'), gif)
  await writeFile(join(root, 'docs', 'image.webp'), webp)
  await writeFile(join(root, 'docs', 'image.jpg'), jpeg)
  await writeFile(join(root, 'docs', 'note.txt'), 'hello')
  return root
}

function services(root: string) {
  const service = {
    authorizeReadOnlyCwd: async (value: string) => {
      if (!isPathWithin(root, value)) throw new TypeError('denied root')
      return value
    },
    authorizePath: async (value: string) => {
      if (!isPathWithin(root, value)) throw new TypeError('denied path')
      return value
    },
  }
  return { prime: service, omp: service, pi: service } satisfies Record<HarnessId, typeof service>
}

describe('local Markdown image resolution', () => {
  it('accepts authorized workspace-relative and file URL images with supported signatures', async () => {
    const root = await fixture()

    await expect(resolveLocalMarkdownImage({ projectRoot: root, source: 'docs/image.png' }, services(root))).resolves.toMatchObject({ ok: true, mimeType: 'image/png' })
    await expect(resolveLocalMarkdownImage({ projectRoot: root, source: 'docs/image.gif' }, services(root))).resolves.toMatchObject({ ok: true, mimeType: 'image/gif' })
    await expect(resolveLocalMarkdownImage({ projectRoot: root, source: 'docs/image.webp' }, services(root))).resolves.toMatchObject({ ok: true, mimeType: 'image/webp' })
    await expect(resolveLocalMarkdownImage({ projectRoot: root, source: new URL(`file://${join(root, 'docs', 'image.jpg')}`).toString(), harness: 'omp' }, services(root))).resolves.toMatchObject({ ok: true, mimeType: 'image/jpeg' })
  })

  it('rejects remote, data, absolute, traversal, unsupported, oversized, and unauthorized inputs', async () => {
    const root = await fixture()
    const outside = await mkdtemp(join(tmpdir(), 'gooey-md-outside-'))
    await writeFile(join(outside, 'escape.png'), png)
    await writeFile(join(root, 'docs', 'large.png'), Buffer.concat([png, Buffer.alloc(1_350_001)]))

    for (const source of ['https://example.test/a.png', 'data:image/png;base64,abc', join(root, 'docs', 'image.png'), `../${outside}/escape.png`, 'docs/note.txt', 'docs/large.png']) {
      await expect(resolveLocalMarkdownImage({ projectRoot: root, source }, services(root))).resolves.toMatchObject({ ok: false })
    }
    await expect(resolveLocalMarkdownImage({ projectRoot: root, source: 'docs/image.png', harness: 'bad' }, services(root))).resolves.toMatchObject({ ok: false })
  })

  it('reads image dimensions from supported headers', () => {
    expect(inspectImage(png)).toMatchObject({ mimeType: 'image/png', width: 1, height: 1 })
    expect(inspectImage(gif)).toMatchObject({ mimeType: 'image/gif', width: 1, height: 1 })
    expect(inspectImage(webp)).toMatchObject({ mimeType: 'image/webp', width: 1, height: 1 })
    expect(inspectImage(Buffer.from('not an image'))).toBeNull()
  })
})
