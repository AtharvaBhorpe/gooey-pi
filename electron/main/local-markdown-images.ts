import { readFile, realpath, stat } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { isAbsolute, resolve } from 'node:path'
import type { HarnessId, LocalMarkdownImageRequest, LocalMarkdownImageResult } from '../../src/types/api'
import type { ProjectService } from './projects'
import { isPathWithin, requireRecord, requireString } from './validation'

const MAX_LOCAL_MARKDOWN_IMAGE_BYTES = 1_350_000
const MAX_LOCAL_MARKDOWN_IMAGE_DIMENSION = 8192

const PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])

type ImageInfo = { mimeType: string; width: number; height: number }

function readUInt24(buffer: Buffer, offset: number): number {
  return buffer[offset]! << 16 | buffer[offset + 1]! << 8 | buffer[offset + 2]!
}

export function inspectImage(buffer: Buffer): ImageInfo | null {
  if (buffer.length >= 24 && buffer.subarray(0, 8).equals(PNG)) {
    return { mimeType: 'image/png', width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) }
  }
  if (buffer.length >= 10 && (buffer.subarray(0, 6).toString('ascii') === 'GIF87a' || buffer.subarray(0, 6).toString('ascii') === 'GIF89a')) {
    return { mimeType: 'image/gif', width: buffer.readUInt16LE(6), height: buffer.readUInt16LE(8) }
  }
  if (buffer.length >= 12 && buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') {
    if (buffer.length >= 30 && buffer.subarray(12, 16).toString('ascii') === 'VP8X') return { mimeType: 'image/webp', width: readUInt24(buffer, 24) + 1, height: readUInt24(buffer, 27) + 1 }
    if (buffer.length >= 30 && buffer.subarray(12, 16).toString('ascii') === 'VP8 ') return { mimeType: 'image/webp', width: buffer.readUInt16LE(26) & 0x3fff, height: buffer.readUInt16LE(28) & 0x3fff }
    if (buffer.length >= 30 && buffer.subarray(12, 16).toString('ascii') === 'VP8L') return { mimeType: 'image/webp', width: 1 + (((buffer[22]! & 0x3f) << 8) | buffer[21]!), height: 1 + (((buffer[24]! & 0x0f) << 10) | (buffer[23]! << 2) | ((buffer[22]! & 0xc0) >> 6)) }
    return { mimeType: 'image/webp', width: 1, height: 1 }
  }
  if (buffer.length >= 4 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    let offset = 2
    while (offset + 9 < buffer.length) {
      while (buffer[offset] === 0xff) offset += 1
      const marker = buffer[offset]
      offset += 1
      if (marker === 0xd8 || marker === 0xd9) continue
      const length = buffer.readUInt16BE(offset)
      if (length < 2 || offset + length > buffer.length) break
      if (marker !== undefined && marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { mimeType: 'image/jpeg', width: buffer.readUInt16BE(offset + 5), height: buffer.readUInt16BE(offset + 3) }
      }
      offset += length
    }
  }
  return null
}

function parseRequest(value: unknown): LocalMarkdownImageRequest & { harness: HarnessId } {
  const input = requireRecord(value, 'request')
  const harness = input.harness === undefined ? 'prime' : input.harness
  if (harness !== 'prime' && harness !== 'omp' && harness !== 'pi') throw new TypeError('Invalid harness')
  return {
    projectRoot: requireString(input.projectRoot, 'projectRoot', { min: 1, max: 4096 }),
    source: requireString(input.source, 'source', { min: 1, max: 4096, trim: true }),
    harness,
  }
}

async function resolveSource(root: string, source: string): Promise<string> {
  if (/^(https?:|data:)/i.test(source)) throw new TypeError('remote and data images are blocked')
  if (/^[a-z][a-z\d+.-]*:/i.test(source)) {
    const url = new URL(source)
    if (url.protocol !== 'file:') throw new TypeError('image URL scheme is not allowed')
    if (url.search || url.hash) throw new TypeError('file image URLs cannot contain query or fragment')
    return realpath(fileURLToPath(url))
  }
  if (isAbsolute(source)) throw new TypeError('absolute image paths are blocked')
  return realpath(resolve(root, source))
}

export async function resolveLocalMarkdownImage(
  rawRequest: unknown,
  projects: Record<HarnessId, Pick<ProjectService, 'authorizeReadOnlyCwd' | 'authorizePath'>>,
): Promise<LocalMarkdownImageResult> {
  try {
    const request = parseRequest(rawRequest)
    const service = projects[request.harness]
    const root = await service.authorizeReadOnlyCwd(request.projectRoot)
    const path = await resolveSource(root, request.source)
    if (!isPathWithin(root, path)) throw new TypeError('image path escapes the workspace')
    await service.authorizePath(path)
    const info = await stat(path)
    if (!info.isFile() || info.size <= 0 || info.size > MAX_LOCAL_MARKDOWN_IMAGE_BYTES) throw new TypeError('image file is too large')
    const buffer = await readFile(path)
    if (buffer.byteLength > MAX_LOCAL_MARKDOWN_IMAGE_BYTES) throw new TypeError('image file is too large')
    const image = inspectImage(buffer)
    if (!image) throw new TypeError('unsupported image type')
    if (image.width <= 0 || image.height <= 0 || image.width > MAX_LOCAL_MARKDOWN_IMAGE_DIMENSION || image.height > MAX_LOCAL_MARKDOWN_IMAGE_DIMENSION) throw new TypeError('image dimensions are too large')
    return { ok: true, dataUrl: `data:${image.mimeType};base64,${buffer.toString('base64')}`, mimeType: image.mimeType }
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) }
  }
}
