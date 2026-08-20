# Local Markdown Images Implementation Plan

> **For agentic workers:** Implement task-by-task with tests and review after each task.

**Goal:** Render authorized local Markdown images and existing attachments as contained previews without enabling remote image loading.

**Architecture:** Keep `MarkdownText` as the renderer. Add a small preload/main-process resolver for workspace-relative image paths, reusing existing path grants and image validation. Pass resolved image payloads into a renderer-owned image component; unresolved or unauthorized sources retain the current placeholder.

**Tech Stack:** Electron IPC/preload, React, TypeScript, react-markdown, Vitest, Playwright Electron.

## Global Constraints

- Remote `http`, `https`, and Markdown `data:` image URLs remain blocked.
- Absolute paths and traversal outside the authorized workspace remain blocked.
- Supported image types: PNG, JPEG, GIF, WebP.
- Existing byte and dimension limits remain authoritative.
- Renderer never reads arbitrary files directly.
- CSP remains unchanged.
- Existing attachment rendering must remain unchanged.

---

### Task 1: Add bounded authorized image resolution

**Files:**
- Modify: `src/types/api.ts`
- Modify: `electron/preload/index.ts`
- Modify: `electron/main/ipc.ts`
- Reuse: existing project path authorization and image validation helpers
- Test: existing backend IPC/project validation test family

**Interface:**

```ts
type LocalMarkdownImageRequest = {
  projectRoot: string
  source: string
}
type LocalMarkdownImageResult = {
  ok: true
  dataUrl: string
  mimeType: string
} | { ok: false; reason: string }
```

Add a renderer-callable API that resolves one Markdown image only after main-process canonicalization and authorization. Reject unsupported schemes, absolute paths, traversal, non-image signatures, oversized payloads, and oversized dimensions. Do not add filesystem access to preload.

- [ ] Write failing authorization and MIME tests.
- [ ] Implement the bounded resolver through the existing IPC trust-boundary pattern.
- [ ] Run the focused backend tests and typecheck.
- [ ] Commit: `feat: authorize local markdown images`

### Task 2: Render local Markdown images

**Files:**
- Modify: `src/components/MarkdownText.tsx`
- Modify: relevant transcript image component/style files
- Test: `tests/backend/markdown.test.ts`
- Test: focused frontend Markdown tests

Add a custom async-capable image component or pre-resolved image map. Accept workspace-relative and authorized `file:` sources, resolve them through the new preload API, and render contained previews with alt text. Preserve the placeholder for failures and all existing remote-image tests.

- [ ] Add failing tests for local success, remote rejection, traversal rejection, and fallback.
- [ ] Implement minimal renderer integration without changing MarkdownText callers.
- [ ] Add contained preview styling.
- [ ] Run focused Markdown tests and typecheck.
- [ ] Commit: `feat: render authorized local markdown images`

### Task 3: Verify packaged behavior

**Files:**
- Modify: `tests/e2e/app.spec.ts`
- Add: fixture image under existing test fixture area only if needed

Add an Electron smoke case proving an authorized workspace-relative image renders while a remote image remains a placeholder. Run focused tests, full Vitest, build, bundle-size verification, and the targeted Electron smoke test.

- [ ] Add fixture and smoke assertions.
- [ ] Run verification commands.
- [ ] Commit: `test: cover local markdown images`
