import { Children, isValidElement, memo, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import rehypeKatex from 'rehype-katex'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import type { HarnessId, LocalMarkdownImageResult } from '@/types/api'
import { openExternalUrl } from '@/lib/desktop-actions'
import { MermaidDiagram } from './MermaidDiagram'

export interface MarkdownImageContext {
  projectRoot: string
  harness?: HarnessId
}

interface MarkdownTextProps {
  text: string
  /** Actively streaming text throttles Markdown re-parses to a coherent committed snapshot. */
  streaming?: boolean
  imageContext?: MarkdownImageContext
}

function openMarkdownLink(event: MouseEvent<HTMLAnchorElement>, href?: string): void {
  if (!href) return
  event.preventDefault()
  if (href.startsWith('#')) {
    try { document.getElementById(decodeURIComponent(href.slice(1)))?.scrollIntoView({ block: 'start' }) } catch { /* malformed fragment */ }
    return
  }
  if (!/^(https?:|mailto:)/i.test(href)) return
  if (window.prime) {
    void openExternalUrl(window.prime.app, href).then((failure) => {
      // Transcript links have no toast surface of their own; the refusal still
      // has to leave a trace instead of looking like a dead link.
      if (failure) console.error('Opening a transcript link failed:', failure)
    })
    return
  }
  window.open(href, '_blank', 'noopener,noreferrer')
}

const markdownPlugins = [remarkGfm, remarkMath]
const markdownRehypePlugins = [rehypeKatex]
type MarkdownPosition = {
  start: { offset?: number }
  end: { offset?: number }
}

export function isClosedMermaidFence(
  markdown: string,
  position: MarkdownPosition | undefined,
): boolean {
  const start = position?.start.offset
  const end = position?.end.offset
  if (start === undefined || end === undefined) return false

  const lines = markdown.slice(start, end).replace(/\r?\n$/, '').split(/\r?\n/)
  const opening = /^ {0,3}(`{3,}|~{3,})[\t ]*mermaid(?:[\t ].*)?$/.exec(lines[0] ?? '')
  if (!opening) return false

  const fence = opening[1]
  if (!fence) return false
  const marker = fence[0]
  const closing = new RegExp(`^ {0,3}${marker}{${fence.length},}[\\t ]*$`)
  return closing.test(lines.at(-1) ?? '')
}

function MarkdownImage({ src, alt, imageContext }: { src?: string; alt?: string; imageContext?: MarkdownImageContext }) {
  const [result, setResult] = useState<LocalMarkdownImageResult | null>(null)

  useEffect(() => {
    setResult(null)
    if (!src || !imageContext || !window.prime || /^(https?:|data:)/i.test(src) || src.startsWith('/')) return
    let cancelled = false
    void window.prime.app.resolveMarkdownImage({ projectRoot: imageContext.projectRoot, source: src, harness: imageContext.harness }).then((next) => {
      if (!cancelled) setResult(next)
    }, () => {
      if (!cancelled) setResult({ ok: false, reason: 'Image unavailable' })
    })
    return () => { cancelled = true }
  }, [src, imageContext])

  if (result?.ok) return <img className="markdown-image" src={result.dataUrl} alt={alt ?? ''} />
  return <span className="markdown-image-placeholder">[Image: {alt || 'attachment'}]</span>
}

function markdownImageSource(src?: string): string | undefined {
  if (!src) return undefined
  if (/^[a-z][a-z\d+.-]*:/i.test(src)) return src.toLowerCase().startsWith('file:') ? src : undefined
  return src
}

const markdownComponents: Components = {
  a: ({ node: _node, href, children, ...props }) => href && (/^(https?:|mailto:|#)/i.test(href))
    ? <a {...props} href={href} rel="noreferrer" onClick={(event) => openMarkdownLink(event, href)}>{children}</a>
    : <span className="markdown-link-unsupported" title={href ? `Project-relative link: ${href}` : undefined}>{children}</span>,
  img: ({ alt }) => <span className="markdown-image-placeholder">[Image: {alt || 'attachment'}]</span>,
}

const baseMarkdownComponents: Components = {
  a: markdownComponents.a,
  img: markdownComponents.img,
}

function createMarkdownComponents(markdown: string, imageContext?: MarkdownImageContext): Components {
  return {
    ...baseMarkdownComponents,
    img({ src, alt }) {
      return <MarkdownImage src={markdownImageSource(src)} alt={alt} imageContext={imageContext} />
    },
    pre({ node, children, ...props }) {
      const [code] = Children.toArray(children)
      if (
        isValidElement<{ className?: string; children?: ReactNode }>(code) &&
        code.props.className?.split(/\s+/).includes('language-mermaid') &&
        isClosedMermaidFence(markdown, node?.position)
      ) {
        const definition = Children.toArray(code.props.children).join('').replace(/\r?\n$/, '')
        return <MermaidDiagram definition={definition} />
      }

      return <pre {...props}>{children}</pre>
    },
  }
}

export const STREAMING_PARSE_INTERVAL_MS = 100

export interface StreamingParseState {
  /** How much of the text is committed to the Markdown parser. */
  boundary: number
  lastParseAt: number
}

/**
 * Decides how much of a streaming message to hand to the Markdown parser: the
 * boundary advances at most every STREAMING_PARSE_INTERVAL_MS, or immediately
 * when the unparsed tail crossed a newline; otherwise the caller keeps the
 * previous coherent snapshot visible and retries after `delayMs`.
 */
export function advanceStreamingParse(
  state: StreamingParseState,
  textLength: number,
  newlineInTail: boolean,
  now: number,
): { state: StreamingParseState; delayMs?: number } {
  if (state.boundary >= textLength) {
    return state.boundary === textLength ? { state } : { state: { boundary: textLength, lastParseAt: now } }
  }
  const elapsed = now - state.lastParseAt
  if (newlineInTail || elapsed >= STREAMING_PARSE_INTERVAL_MS) {
    return { state: { boundary: textLength, lastParseAt: now } }
  }
  return { state, delayMs: STREAMING_PARSE_INTERVAL_MS - elapsed }
}

/** Render model-authored Markdown without enabling raw HTML or remote images. */
export const MarkdownText = memo(function MarkdownText({ text, streaming = false, imageContext }: MarkdownTextProps) {
  const parseStateRef = useRef<StreamingParseState>({ boundary: text.length, lastParseAt: 0 })
  const [, setParseRevision] = useState(0)

  useEffect(() => {
    if (!streaming) {
      if (parseStateRef.current.boundary !== text.length) {
        parseStateRef.current = { boundary: text.length, lastParseAt: parseStateRef.current.lastParseAt }
        setParseRevision((revision) => revision + 1)
      }
      return
    }
    const decide = (): number | undefined => {
      const current = parseStateRef.current
      const newlineInTail = text.indexOf('\n', Math.min(current.boundary, text.length)) !== -1
      const result = advanceStreamingParse(current, text.length, newlineInTail, Date.now())
      if (result.state !== current) {
        parseStateRef.current = result.state
        setParseRevision((revision) => revision + 1)
      }
      return result.delayMs
    }
    const delayMs = decide()
    if (delayMs === undefined) return
    const timer = window.setTimeout(() => { decide() }, delayMs)
    return () => window.clearTimeout(timer)
  }, [streaming, text])

  const boundary = streaming ? Math.min(parseStateRef.current.boundary, text.length) : text.length
  const parsedText = boundary === text.length ? text : text.slice(0, boundary)
  // Keep the committed Markdown subtree intact between parses. Rendering the
  // unparsed suffix as a sibling block makes punctuation and partial words
  // jump onto separate lines while tokens are still arriving.
  const markdown = useMemo(
    () => (
      <ReactMarkdown
        remarkPlugins={markdownPlugins}
        rehypePlugins={markdownRehypePlugins}
        components={createMarkdownComponents(parsedText, imageContext)}
        skipHtml
      >
        {parsedText}
      </ReactMarkdown>
    ),
    [parsedText, imageContext],
  )
  return <div className="prose">{markdown}</div>
})
