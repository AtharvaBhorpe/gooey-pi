# KaTeX and Mermaid Markdown Rendering Design

## Status

Approved for specification review on 2026-08-20.

## Goal

Render standard LaTeX math and Mermaid diagrams in every surface that uses `MarkdownText`, including transcripts, streaming output, reasoning details, summaries, and inspector content.

Success means:

- `$...$` renders inline math.
- `$$...$$` renders display math.
- Closed fenced `mermaid` blocks render local SVG diagrams.
- Unfinished streaming syntax remains readable source until its delimiter or fence closes.
- Invalid diagrams fall back to their source without breaking surrounding Markdown.
- Existing Markdown security, link handling, image blocking, and streaming throttling remain intact.

## Constraints

- Keep all rendering behind `src/components/MarkdownText.tsx`.
- Keep raw Markdown HTML disabled.
- Do not weaken the renderer Content Security Policy.
- Do not add IPC, preload, main-process, settings, or network behavior.
- Treat model and user Markdown as untrusted input.
- Preserve the existing coherent-snapshot parse limit of one update per 100 ms during streaming.
- Avoid loading Mermaid for content that contains no complete Mermaid diagram.

## Decision

Extend the existing `react-markdown` pipeline instead of replacing or preprocessing it.

- Add `remark-math` to parse inline and display math.
- Add `rehype-katex` and KaTeX's packaged stylesheet to render math.
- Route complete fenced `mermaid` code blocks to one focused React component.
- Dynamically import `mermaid` when the first complete diagram mounts.
- Keep ordinary fenced code rendering as the source and failure fallback.

This design adds four runtime dependencies: `remark-math`, `rehype-katex`, `katex`, and `mermaid`.

## Alternatives Considered

### Unified rehype diagram pipeline

A larger Markdown-to-HTML pipeline could process both math and diagrams as rehype transforms. Existing Mermaid rehype integrations often require raw HTML handling or browser-backed build tooling. That expands the security and packaging surface without improving the user-visible result.

### Custom Markdown preprocessing

A preprocessor could replace math delimiters and Mermaid fences before `react-markdown` runs. This would create a second parser for escaping, nesting, and incomplete streaming input. Standard plugins handle math syntax with less project-owned code.

### Eager Mermaid loading

A static Mermaid import would simplify the component by a few lines. It would also add Mermaid's large parser and layout code to every Markdown view, including sessions with no diagrams. Lazy loading keeps the ordinary transcript path smaller.

## Architecture

### Markdown pipeline

`MarkdownText` remains the only public rendering entry point. Its current GFM plugin, component map, `skipHtml`, image policy, and URL allowlist remain in place.

The pipeline becomes:

1. Receive a coherent Markdown source snapshot.
2. Parse GFM and math syntax with `remark-gfm` and `remark-math`.
3. Render math nodes with `rehype-katex`.
4. Render ordinary Markdown through the existing component map.
5. For a `language-mermaid` code node, verify that the source range contains a matching closing fence.
6. Render a verified complete block through `MermaidDiagram`; otherwise render the existing code block.

No caller needs a new prop or alternate renderer.

### Complete-fence detection

`react-markdown` exposes source positions on Markdown AST nodes. The code renderer will inspect the source slice for the node, read the opening backtick or tilde fence, and require a closing fence of the same marker with at least the opening length. Up to three leading spaces remain valid Markdown fence indentation.

An unclosed fence remains ordinary code. This check prevents Mermaid imports and parse attempts while the model is still emitting the diagram.

Math completion remains the responsibility of `remark-math`. Text without a closing math delimiter stays text.

### Mermaid component

`MermaidDiagram` has one responsibility: turn a complete Mermaid source string into a local SVG or show the source fallback.

On mount or source change it will:

1. Keep the original escaped code visible while rendering is pending.
2. Await one module-level promise that imports Mermaid and initializes it once with `startOnLoad: false`, `securityLevel: 'strict'`, and HTML labels disabled.
3. Render with an instance-safe identifier.
4. Ignore stale asynchronous results after the source changes or the component unmounts.
5. Replace the source fallback with the generated SVG only after a successful render.

The component will not call Mermaid binding functions, enable diagram links, or add interactive controls.

## Security

- Raw Markdown HTML remains disabled through `skipHtml`.
- Mermaid uses strict security mode and local execution.
- HTML labels and click handlers remain disabled.
- The renderer CSP remains unchanged.
- No diagram can request network resources because the current CSP permits no renderer network connection.
- Existing URL transformation, remote-image blocking, and element overrides remain authoritative for ordinary Markdown.
- A parse or render error returns to escaped source code rather than accepting partial generated markup.

Mermaid already sanitizes generated content in strict mode, so this design does not add a second DOM sanitizer dependency.

## Presentation and Accessibility

- KaTeX keeps its default visual HTML and MathML output.
- Inline math follows surrounding text flow.
- Display math uses horizontal overflow rather than widening its parent.
- Mermaid diagrams render inside a neutral contained surface that remains legible in light and dark application themes.
- SVG width is constrained to its container; oversized diagrams scroll horizontally.
- Failed diagrams show the escaped source and a concise render-error label.
- The first version adds no zoom, pan, download, edit, export, or theme controls.

## Error Handling

The renderer catches Mermaid import, parse, and SVG generation failures. A failure affects only that diagram. Surrounding Markdown continues rendering.

The fallback preserves the original fenced source and reports that the diagram could not render. It does not expose stack traces or Mermaid internals in the transcript.

Stale promises cannot replace newer streamed source because each render effect records cancellation before committing its result.

## Performance

- Mermaid loads only after a complete diagram appears.
- Unclosed fences do not invoke Mermaid.
- Existing 100 ms coherent-snapshot throttling remains unchanged.
- Each complete source change triggers at most one Mermaid render for that component instance.
- No global observer, polling loop, or second Markdown parse is introduced.

## Files

Expected production changes:

- `package.json`
- `package-lock.json`
- `src/components/MarkdownText.tsx`
- `src/components/MermaidDiagram.tsx`
- `src/styles/transcript.css`
- `src/main.tsx` for the single KaTeX CSS import

Expected test changes stay within the existing Markdown and Electron test structure.

## Verification Contract

Automated checks must cover these observable behaviors:

1. Existing GFM structures still render.
2. Existing safe-link, blocked-image, and raw-HTML behavior remains unchanged.
3. Inline math produces KaTeX markup and accessible MathML.
4. Display math produces KaTeX display markup.
5. A closed Mermaid fence reaches the diagram renderer.
6. An open Mermaid fence remains ordinary code and does not load Mermaid.
7. Invalid Mermaid source falls back to escaped source without affecting adjacent Markdown.
8. A stale asynchronous Mermaid result cannot replace newer source.
9. Streaming Markdown retains its current parse throttle.
10. An Electron smoke scenario renders real KaTeX and Mermaid output under the production renderer CSP.

Implementation verification will run the narrow Markdown tests first, then the project's build and relevant Electron smoke path using the pinned Node 24.15.0 and npm 12.0.2 toolchain.

## Explicitly Out of Scope

- User-defined KaTeX macros
- Additional math delimiter conventions
- Mermaid configuration UI
- Diagram editing, exporting, zooming, or panning
- Remote assets or external diagram services
- Main-process rendering
- IPC or preload API changes
- A second Markdown renderer
