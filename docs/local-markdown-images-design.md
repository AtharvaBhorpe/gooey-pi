# Local Markdown Images Design

## Goal

Render local Markdown images in all `MarkdownText` surfaces while preserving the
current security model. Keep remote images blocked.

## Decision

Use the existing `MarkdownText` renderer and current transcript image component.
Attachments already represented as local image payloads continue through the
existing path. Workspace-relative Markdown image paths resolve through a new
preload-backed, main-process-authorized image read.

Accepted sources:

- workspace-relative paths
- `file:` URLs resolving inside the authorized workspace
- existing local attachment payloads

Rejected sources:

- `http:` and `https:` URLs
- `data:` URLs from Markdown
- absolute paths
- traversal outside the authorized workspace
- unsupported image MIME types

Supported MIME types remain PNG, JPEG, GIF, and WebP. Existing bounded image
size and dimension limits apply. The renderer displays contained previews with
alt text and a text fallback when loading or authorization fails.

## Security

React never reads arbitrary files. The preload API requests a bounded image
payload from the main process. The main process canonicalizes the path,
requires an authorized workspace root, checks the MIME signature, enforces byte
and dimension limits, and returns a data URL or an explicit failure. CSP remains
unchanged. Remote image loading stays disabled.

## UI

Images render at `max-width: 100%` with preserved aspect ratio. No lightbox,
zoom, download button, remote fetch, or image editor is added in this slice.

## Verification

Add tests for accepted local paths, traversal and absolute-path rejection,
remote/data URL rejection, unsupported MIME rejection, size limits, and
contained Markdown rendering. Add an Electron smoke check using a fixture image
inside the authorized project root.
