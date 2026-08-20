# KaTeX and Mermaid Markdown Rendering Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Render standard LaTeX math and complete fenced Mermaid diagrams across every `MarkdownText` surface without weakening renderer security or slowing ordinary Markdown sessions.

**Architecture:** Extend the existing `react-markdown` pipeline with `remark-math` and `rehype-katex`. Keep Mermaid outside the rehype HTML pipeline: a custom `pre` renderer recognizes only complete `mermaid` fences and delegates them to a lazy, strict, client-side component with source fallback.

**Tech Stack:** React 19, TypeScript 7, `react-markdown` 10, `remark-math`, `rehype-katex`, KaTeX, Mermaid, Vitest 4, jsdom, Playwright Electron, Biome.

## Global Constraints

- Use Node 24.15.0 from `.nvmrc` and npm 12.0.2.
- Keep `src/components/MarkdownText.tsx` as the only public rich-text renderer.
- Apply math and Mermaid support to every existing `MarkdownText` caller.
- Preserve `skipHtml`, safe-link handling, remote-image blocking, and the renderer CSP.
- Keep Mermaid local with `securityLevel: 'strict'`, `startOnLoad: false`, `theme: 'neutral'`, and flowchart HTML labels disabled.
- Do not add IPC, preload, main-process, settings, network, editor, export, zoom, pan, macro, or theme-control behavior.
- Keep unfinished streaming syntax as escaped text or code until its delimiter or fence closes.
- Keep the existing coherent-snapshot Markdown throttle at 100 ms.
- Lazy-load Mermaid only after a complete Mermaid fence appears.
- Keep current bundle budgets: initial renderer 1280 KiB, largest chunk 600 KiB, total renderer JS/CSS 2.25 MiB.
- Do not raise bundle budgets. A budget failure requires revisiting the design.

## File Structure

- Modify `package.json` and `package-lock.json`: add the four renderer dependencies as dev dependencies, matching existing bundled renderer-library placement.
- Modify `src/components/MarkdownText.tsx`: add math plugins, complete-fence detection, and the custom `pre` renderer.
- Create `src/components/MermaidDiagram.tsx`: own lazy Mermaid loading, strict initialization, asynchronous state, stale-result cancellation, SVG display, and source fallback.
- Modify `src/main.tsx`: import KaTeX's packaged stylesheet once.
- Modify `src/styles/transcript.css`: constrain display math and style diagram success and fallback states with existing theme variables.
- Modify `tests/backend/markdown.test.ts`: cover math output, complete/open Mermaid routing, and security regressions.
- Modify `tests/frontend/markdown-streaming.test.ts`: prove an open streaming fence stays code and renders only after closure.
- Create `tests/frontend/mermaid-diagram.test.ts`: cover strict initialization, pending source, successful SVG, failure fallback, and stale-result cancellation.
- Modify `tests/e2e/app.spec.ts`: add one rich assistant fixture event and one production-CSP smoke test.

## Reference Sources

- `react-markdown` plugins, components, `skipHtml`, and security: https://github.com/remarkjs/react-markdown
- Math syntax and KaTeX transform: https://github.com/remarkjs/remark-math and https://github.com/remarkjs/remark-math/tree/main/packages/rehype-katex
- Mermaid initialization and render API: https://mermaid.js.org/config/usage.html
- Mermaid strict security and secure configuration: https://mermaid.js.org/config/schema-docs/config.html

---

### Task 1: Add accessible KaTeX rendering

**Files:**
- Modify: `package.json`
- Modify: `package-lock.json`
- Modify: `src/components/MarkdownText.tsx:1-109`
- Modify: `src/main.tsx:1-7`
- Modify: `src/styles/transcript.css:36-57`
- Test: `tests/backend/markdown.test.ts`

**Interfaces:**
- Consumes: existing `MarkdownTextProps` with `text: string` and optional `streaming: boolean`.
- Produces: the unchanged `MarkdownText` component with `$...$` inline math and `$$...$$` display math.
- Preserves: existing GFM plugin, component overrides, URL allowlist, image blocking, and `skipHtml`.

- [ ] **Step 1: activate the pinned toolchain and install the math packages**

```bash
nvm use 24.15.0
npm run toolchain:bootstrap
npm ci
npm install --save-dev remark-math rehype-katex katex
```

Expected: `node --version` reports `v24.15.0`; npm updates only `package.json` and `package-lock.json` for these packages and their transitive dependencies.

- [ ] **Step 2: add a failing server-rendered math contract**

Add this behavior test beside the existing `MarkdownText` static-markup tests in `tests/backend/markdown.test.ts`:

```tsx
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
```

Keep the existing tests for GFM, links, images, and skipped raw HTML unchanged. They are regression coverage for the same pipeline.

- [ ] **Step 3: run the test and confirm it fails for the missing math transform**

```bash
npx vitest run tests/backend/markdown.test.ts
```

Expected: the new test fails because the output contains literal math delimiters and no `katex` or MathML markup. Existing Markdown tests pass.

- [ ] **Step 4: wire the standard math plugins into `MarkdownText`**

Update the imports and plugin arrays in `src/components/MarkdownText.tsx`:

```tsx
import rehypeKatex from 'rehype-katex'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'

const markdownPlugins = [remarkGfm, remarkMath]
const markdownRehypePlugins = [rehypeKatex]
```

Pass both arrays to the existing `ReactMarkdown` call while retaining `skipHtml` and the current component map:

```tsx
<ReactMarkdown
  remarkPlugins={markdownPlugins}
  rehypePlugins={markdownRehypePlugins}
  components={markdownComponents}
  skipHtml
>
  {parsedText}
</ReactMarkdown>
```

Do not enable `rehype-raw` or alter URL transformation.

- [ ] **Step 5: import KaTeX CSS once and constrain display formulas**

In `src/main.tsx`, import KaTeX before the application stylesheet so project styles can override vendor defaults:

```tsx
import 'katex/dist/katex.min.css'
import './styles.css'
```

Add this near the existing `.prose` rules in `src/styles/transcript.css`:

```css
.prose .katex-display {
  max-width: 100%;
  overflow-x: auto;
  overflow-y: hidden;
  padding-block: 0.125rem;
}
```

- [ ] **Step 6: verify math and the unchanged Markdown security contract**

```bash
npx vitest run tests/backend/markdown.test.ts
npm run typecheck
npm run lint
```

Expected: all commands pass. The math test sees KaTeX and MathML; existing raw-HTML, link, and image tests remain green.

- [ ] **Step 7: commit the math slice**

```bash
git add package.json package-lock.json src/components/MarkdownText.tsx src/main.tsx src/styles/transcript.css tests/backend/markdown.test.ts
git commit -m "feat: render LaTeX in Markdown"
```

---

### Task 2: Render complete Mermaid fences with lazy strict Mermaid

**Files:**
- Modify: `package.json`
- Modify: `package-lock.json`
- Create: `src/components/MermaidDiagram.tsx`
- Modify: `src/components/MarkdownText.tsx:1-109`
- Modify: `src/styles/transcript.css:36-57`
- Modify: `tests/backend/markdown.test.ts`
- Modify: `tests/frontend/markdown-streaming.test.ts`
- Create: `tests/frontend/mermaid-diagram.test.ts`

**Interfaces:**
- Produces: `MermaidDiagram({ definition }: { definition: string })`.
- Produces: `isClosedMermaidFence(markdown: string, position: MarkdownPosition | undefined): boolean` exported from `MarkdownText.tsx` for direct boundary tests.
- Produces: `createMarkdownComponents(markdown: string): Components`, private to `MarkdownText.tsx`.
- Consumes: the `pre` node source position and its single `code.language-mermaid` child from `react-markdown`.
- Fallback: ordinary `<pre><code className="language-mermaid">...</code></pre>` for open fences; source-visible pending/error UI for complete fences.

- [ ] **Step 1: install Mermaid without changing bundler configuration**

```bash
npm install --save-dev mermaid
```

Expected: `package.json` and `package-lock.json` change. `electron.vite.config.ts` remains untouched because Vite already emits dynamic imports as asynchronous chunks.

- [ ] **Step 2: write failing fence-boundary and Markdown-routing tests**

Add direct boundary tests to `tests/backend/markdown.test.ts`:

```tsx
it('requires a matching closing Mermaid fence', () => {
  const closed = '```mermaid\ngraph TD\n  A --> B\n```'
  const open = '```mermaid\ngraph TD\n  A --> B'
  const longer = '````mermaid\ngraph TD\n  A --> B\n````\n'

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
```

Import `isClosedMermaidFence` with `MarkdownText`. Add a tilde-fence case if the current test table groups Markdown fence variants.

- [ ] **Step 3: run the backend test and confirm the missing exports and rendering fail**

```bash
npx vitest run tests/backend/markdown.test.ts
```

Expected: failure because `isClosedMermaidFence` and Mermaid routing do not exist.

- [ ] **Step 4: write failing client tests for Mermaid lifecycle and stale results**

Create `tests/frontend/mermaid-diagram.test.ts` with jsdom and a hoisted module mock:

```tsx
// @vitest-environment jsdom
import { act } from 'react'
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
      root.render(<MermaidDiagram definition="graph TD\nA --> B" />)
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
      root.render(<MermaidDiagram definition="not a diagram" />)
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
      root.render(<MermaidDiagram definition="graph TD\nA --> B" />)
    })
    await act(async () => {
      root.render(<MermaidDiagram definition="graph TD\nA --> C" />)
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
})
```

The third test defends the cancellation invariant rather than implementation details.

- [ ] **Step 5: run the component test and confirm the missing component fails**

```bash
npx vitest run tests/frontend/mermaid-diagram.test.ts
```

Expected: failure because `src/components/MermaidDiagram.tsx` does not exist.

- [ ] **Step 6: implement one cached Mermaid loader and source-safe component**

Create `src/components/MermaidDiagram.tsx`:

```tsx
import { useEffect, useId, useState } from 'react'

type MermaidState =
  | { status: 'pending' }
  | { status: 'rendered'; svg: string }
  | { status: 'error' }

let mermaidPromise: Promise<(typeof import('mermaid'))['default']> | undefined

function loadMermaid() {
  mermaidPromise ??= import('mermaid').then(({ default: mermaid }) => {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: 'neutral',
      flowchart: { htmlLabels: false },
    })
    return mermaid
  })
  return mermaidPromise
}

function MermaidSource({ definition, error }: { definition: string; error: boolean }) {
  return (
    <div className="mermaid-diagram" data-state={error ? 'error' : 'pending'}>
      {error ? (
        <div className="mermaid-diagram__error" role="status">
          Diagram could not be rendered.
        </div>
      ) : null}
      <pre>
        <code className="language-mermaid">{definition}</code>
      </pre>
    </div>
  )
}

export function MermaidDiagram({ definition }: { definition: string }) {
  const reactId = useId().replaceAll(':', '')
  const [state, setState] = useState<MermaidState>({ status: 'pending' })

  useEffect(() => {
    let cancelled = false
    setState({ status: 'pending' })

    void loadMermaid()
      .then((mermaid) => mermaid.render(`mermaid-${reactId}`, definition))
      .then(({ svg }) => {
        if (!cancelled) setState({ status: 'rendered', svg })
      })
      .catch(() => {
        if (!cancelled) setState({ status: 'error' })
      })

    return () => {
      cancelled = true
    }
  }, [definition, reactId])

  if (state.status !== 'rendered') {
    return <MermaidSource definition={definition} error={state.status === 'error'} />
  }

  return (
    <div className="mermaid-diagram" data-state="rendered">
      <div
        aria-label="Mermaid diagram"
        className="mermaid-diagram__svg"
        role="img"
        dangerouslySetInnerHTML={{ __html: state.svg }}
      />
    </div>
  )
}
```

Keep the raw SVG assignment limited to Mermaid output produced under strict mode. Do not call Mermaid's returned binding function.

- [ ] **Step 7: implement complete-fence detection and the custom `pre` renderer**

In `src/components/MarkdownText.tsx`, import the required React and component types:

```tsx
import { Children, isValidElement, memo, type ReactNode, useMemo, useRef, useState } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import { MermaidDiagram } from './MermaidDiagram'
```

Define the local position shape and boundary helper:

```tsx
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

  const marker = opening[1][0]
  const minimumLength = opening[1].length
  const closing = new RegExp(`^ {0,3}${marker}{${minimumLength},}[\\t ]*$`)
  return closing.test(lines.at(-1) ?? '')
}
```

Preserve the existing anchor and image components in a base map, then create the source-aware `pre` override:

```tsx
const baseMarkdownComponents: Components = {
  a: markdownComponents.a,
  img: markdownComponents.img,
}

function createMarkdownComponents(markdown: string): Components {
  return {
    ...baseMarkdownComponents,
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
```

Adapt the existing static component map rather than duplicating its anchor and image bodies. In the memoized `ReactMarkdown` render, call `createMarkdownComponents(parsedText)` so fence positions are checked against the same coherent source snapshot being parsed.

- [ ] **Step 8: add the streaming closure regression test**

In `tests/frontend/markdown-streaming.test.ts`, mock `MermaidDiagram` before importing `MarkdownText`:

```tsx
vi.mock('../../src/components/MermaidDiagram', () => ({
  MermaidDiagram: ({ definition }: { definition: string }) => (
    <div data-testid="mermaid-rendered">{definition}</div>
  ),
}))
```

Add the complete test body using the file's existing `render(text)` helper and fake timers:

```tsx
it('renders Mermaid only after a streaming fence closes', async () => {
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
```

Use the existing jsdom root and `globalThis.IS_REACT_ACT_ENVIRONMENT` setup. Do not introduce a second clock or custom scheduler.

- [ ] **Step 9: style formulas, diagrams, pending source, and errors with existing variables**

Add near `.prose` in `src/styles/transcript.css`:

```css
.prose .mermaid-diagram {
  max-width: 100%;
  margin-block: 0.75rem;
  overflow-x: auto;
}

.prose .mermaid-diagram__svg {
  min-width: max-content;
  padding: 0.75rem;
  border: 1px solid var(--border);
  border-radius: 0.5rem;
  background: var(--surface-subtle);
}

.prose .mermaid-diagram__svg > svg {
  display: block;
  height: auto;
  margin-inline: auto;
}

.prose .mermaid-diagram__error {
  margin-block-end: 0.375rem;
  color: var(--danger);
  font-size: 0.8125rem;
}
```

The pending and error states reuse the existing `.prose pre` styling for source. Do not copy code-block colors into the new selectors.

- [ ] **Step 10: run the focused Mermaid and Markdown checks**

```bash
npx vitest run tests/backend/markdown.test.ts tests/frontend/markdown-streaming.test.ts tests/frontend/mermaid-diagram.test.ts
npm run typecheck
npm run lint
```

Expected: all focused contracts pass. TypeScript accepts the `Components['pre']` implementation without casts to `any`; Biome reports no formatting or lint violations.

- [ ] **Step 11: commit the Mermaid slice**

```bash
git add package.json package-lock.json src/components/MarkdownText.tsx src/components/MermaidDiagram.tsx src/styles/transcript.css tests/backend/markdown.test.ts tests/frontend/markdown-streaming.test.ts tests/frontend/mermaid-diagram.test.ts
git commit -m "feat: render Mermaid diagrams in Markdown"
```

---

### Task 3: Prove production-CSP rendering and bundle limits

**Files:**
- Modify: `tests/e2e/app.spec.ts:126-146`
- Verify: `electron.vite.config.ts`
- Verify: release bundle-size configuration reached by `npm run release:bundle-size`

**Interfaces:**
- Consumes: the fixture session selected by `.session-row-wrap` containing `Hermetic desktop fixture`.
- Consumes: production selectors `.katex`, `.katex-mathml`, `.mermaid-diagram__svg svg`, and `.mermaid-diagram__error`.
- Produces: one Electron smoke contract proving KaTeX and Mermaid execute under the packaged renderer CSP.

- [ ] **Step 1: add a rich assistant event to the existing fixture JSONL**

After the `fixture-goal-summary` event in `tests/e2e/app.spec.ts`, append this event to the fixture lines:

```ts
JSON.stringify({
  type: 'message',
  id: 'fixture-rich-markdown',
  parentId: 'fixture-goal-summary',
  message: {
    timestamp: '2026-08-20T12:00:04.000Z',
    role: 'assistant',
    content: [
      {
        type: 'text',
        text: [
          'Inline math $E = mc^2$.',
          '',
          '$$',
          '\\int_0^1 x^2 \\, dx',
          '$$',
          '',
          '```mermaid',
          'graph TD',
          '  A[Prompt] --> B[Rendered answer]',
          '```',
        ].join('\n'),
      },
    ],
  },
}),
```

Keep the event harness-scoped through the existing fixture session. Do not change unrelated fixture events or their IDs.

- [ ] **Step 2: write the failing Electron smoke test**

Inside the existing Prime Work desktop smoke suite, use the established fixture-session selection flow and add:

```ts
test('renders math and Mermaid in assistant Markdown', async () => {
  await page
    .locator('.session-row-wrap')
    .filter({ hasText: 'Hermetic desktop fixture' })
    .locator('.session-row')
    .click()

  await expect(page.locator('.katex').first()).toBeVisible()
  await expect(page.locator('.katex-mathml').first()).toBeAttached()
  await expect(page.locator('.mermaid-diagram__svg svg')).toBeVisible()
  await expect(page.locator('.mermaid-diagram__error')).toHaveCount(0)
})

- [ ] **Step 3: run the targeted smoke test against the production build**

```bash
npm run build && npx playwright test tests/e2e/app.spec.ts --grep "renders math and Mermaid"
```

Expected: the smoke test passes. If it fails because of the fixture event shape, dynamic Mermaid chunk, CSP, or SVG rendering, fix the source cause in the Task 1 or Task 2 files; do not loosen CSP or weaken the assertion.

- [ ] **Step 4: verify the full changed surface and bundle budgets**

```bash
npx vitest run tests/backend/markdown.test.ts tests/frontend/markdown-streaming.test.ts tests/frontend/mermaid-diagram.test.ts
npm run typecheck
npm run lint
npm run build
npm run release:bundle-size
npm run build && npx playwright test tests/e2e/app.spec.ts --grep "renders math and Mermaid"
```

Expected: every command passes. `electron.vite.config.ts` remains unchanged. Mermaid is emitted outside the initial renderer graph, and the existing 1280 KiB initial, 600 KiB largest-chunk, and 2.25 MiB total JS/CSS budgets pass unchanged.

- [ ] **Step 5: commit the production smoke contract**

```bash
git add tests/e2e/app.spec.ts
git commit -m "test: cover rich Markdown rendering"
```

## Final Review Checklist

- [ ] `MarkdownText` still has one rendering path for every caller.
- [ ] Raw HTML remains skipped; safe links and blocked remote images retain their tests.
- [ ] Inline and display math include KaTeX MathML.
- [ ] Open Mermaid fences never import or invoke Mermaid.
- [ ] Complete Mermaid fences render through a valid `div` tree, never `pre > div`.
- [ ] Mermaid initialization is cached and strict.
- [ ] Pending and failed diagrams preserve escaped source.
- [ ] Stale asynchronous results cannot replace newer streamed source.
- [ ] No IPC, preload, main-process, CSP, settings, or bundler-config changes landed.
- [ ] Bundle budgets pass without increases.
- [ ] The Electron smoke test observes real SVG and KaTeX output.
