# mindmaplib Vue Adapter Specification

Status: accepted.
Date: 2026-08-09.
Owner: Andrew Arto.
Spec-ID: MML-B-0012.
Spec-Version: 1.0.0+backlog.0012.
Backlog lane: backlog.
Depends-on: MML-B-0001, MML-B-0002, MML-B-0003, MML-B-0004, MML-B-0005, MML-B-0008, MML-B-0009, MML-B-0010.
Supersedes: none.
Split-into: none.
Process: SDLC.md, AGENTS.md, docs/runbooks/DEVELOPMENT_PROCESS.md.

## Request

Add a production-ready Vue 3 adapter for the existing framework-agnostic
mindmap engine. This work owns the library package and adapter only. A separate
agent owns any Vue demo.

## Product Context

- Intended users: developers embedding mindmaplib into Vue 3 applications.
- Stage: early public open-source release.
- Deployment topology: an npm package consumed by host applications.
- Existing infrastructure: the pnpm monorepo, `@mindmaplib/core`, Tiptap,
  Changesets, Vitest, tsup, ESLint, and dependency-cruiser.
- Direct irreversible risks: none. The adapter is client-side UI code and does
  not own persistence or deployment.

## Goals

1. Publishable `@mindmaplib/vue` package with Vue 3 Composition API and strict
   TypeScript.
2. Behavioral parity with the current `@mindmaplib/react` adapter for the
   supported desktop interaction model:
   - canvas and outline projections of one `MindmapEditor`;
   - SVG edges, HTML nodes, grid, pan, zoom, fit-to-screen, viewport culling;
   - selection, marquee multi-selection, atomic group drag, and one-step undo;
   - keyboard navigation, add/delete/edit, undo/redo guards;
   - one active Tiptap editor, static sanitized HTML for idle nodes;
   - outline collapse/expand, search, roving focus, and drag/drop reparenting;
   - node measurement and automatic layout updates;
   - host callbacks/events and optional custom node rendering.
3. Keep `@mindmaplib/core` framework-agnostic and DOM-free.
4. Integrate the Vue package into build, typecheck, test, coverage, publication,
   and package-boundary gates.
5. Prepare a Changesets-driven initial `0.1.0` release without publishing it
   manually.

## Non-Goals

- Any file under `demo/`.
- A Vue demo, example application, route, screenshot, or deployment.
- Changes to `@mindmaplib/react` behavior or source.
- Refactoring React and Vue into a new shared UI package.
- Mobile/touch/pointer-event support.
- SSR rendering of the interactive canvas.
- Real-time collaboration, presence, CRDT transport, or persistence UI.
- New core abstractions unless a concrete failing Vue contract proves the
  current public core API is insufficient.
- New providers, services, build systems, or publishing mechanisms.

## Scope Boundary

Expected production scope:

- `packages/vue/**`
- repository package/build/test/boundary configuration required to recognize
  `@mindmaplib/vue`
- publication metadata tests
- package and repository documentation
- one Changeset for the new package

`packages/core/**` may change only if a test demonstrates a real public-API gap
that blocks both framework adapters. No core change is currently expected.

Forbidden scope:

- `demo/**`
- `packages/react/**`
- `.github/workflows/**`

The final changed-file review must show zero `demo/**` paths.

## Technology and Package Contract

Use versions compatible with the repository lockfile and the versions verified
on 2026-08-09:

- Vue: current Vue 3 line (`3.5.41` verified), peer range `^3.5.0`.
- `@tiptap/vue-3`: current Tiptap 3 line (`3.29.2` verified).
- `@vue/test-utils`: current 2.x line (`2.4.11` verified).
- Existing Tiptap core, StarterKit, Link, DOMPurify, and d3 dependencies.

Package name: `@mindmaplib/vue`.

Initial manifest version: `0.0.0`. Add a minor Changeset so the normal Version
Packages PR creates `0.1.0`. Never run `npm publish` or `pnpm publish` manually.

Required manifest behavior:

- ESM output and generated declarations.
- Root export plus `./styles.css` export.
- `dist`, `README.md`, and `LICENSE` are the complete published file list.
- `@mindmaplib/core` is a caret-semver peer dependency and a `workspace:*`
  development dependency.
- `vue` is a peer dependency and must not be bundled.
- adapter runtime dependencies are externalized by tsup where appropriate.
- stylesheet is declared as a package side effect.
- public npm access and provenance metadata match existing packages.

Prefer TypeScript `defineComponent`/Composition API components and render
functions so the package can use the existing tsup pipeline without adding a
second bundler or SFC plugin. A different implementation requires a concrete
build reason, not stylistic preference.

## Package Boundary Contract

- Core must not import Vue, `@tiptap/vue-3`, `@mindmaplib/vue`, React, or demo.
- Vue may import core only through `@mindmaplib/core` public exports.
- Vue must not import React, `@mindmaplib/react`, demo, or physical paths into
  another package.
- Demo remains unchanged and is not made dependent on Vue in this task.
- Dependency-cruiser, ESLint restrictions, and the custom package-boundary
  script must enforce these rules.

## Public API

The root entry point must export:

- `Mindmap`
- `CanvasView`
- `NodeView`
- `EdgeView`
- `OutlineView`
- `useEditor`
- `useKeyboard`
- `useNodeMeasures`
- `sanitizeMindmapHtml`
- `textExcerpt`
- `fullPlainText`
- adapter props, renderer, event, and keyboard-handler TypeScript types

### Mindmap Props

Vue props should preserve the established adapter concepts and defaults:

```typescript
interface MindmapProps {
  editor: MindmapEditor
  layoutMode?: LayoutMode
  selectToCenter?: boolean
  showOutline?: boolean
  outlineWidth?: number
  outlineShowToolbar?: boolean
  outlineSearchable?: boolean
  showGrid?: boolean
  gridType?: 'dots' | 'lines' | 'none'
  tiptapExtensions?: Extensions
  customNodeRenderer?: CustomNodeRenderer
  confirmDelete?: (node: MindmapNode) => Promise<boolean> | boolean
  className?: string
}
```

Defaults must match the React adapter: outline shown, width 280px, grid shown,
dot grid, free-float editor state unless `layoutMode` is supplied, no automatic
selection centering, toolbar hidden, and search hidden.

### Vue Events

Use Vue emits rather than React callback props:

- `change(transaction, doc)`
- `selection-change(nodeId)`
- `ready(editor)`
- `node-double-click(nodeId, MouseEvent)`

The double-click event must be cancellable: if the native event is
`defaultPrevented` by the host listener, the adapter must not enter edit mode.
Do not invent adapter-owned persistence behavior merely to emit save events.
Persistence remains host-controlled through core.

### Custom Node Renderer

A custom renderer receives:

```typescript
interface CustomNodeRendererProps {
  node: MindmapNode
  editor: MindmapEditor
  isEditing: boolean
  html: string
}

type CustomNodeRenderer = (
  props: CustomNodeRendererProps,
) => VNodeChild
```

`html` must already be sanitized. The renderer controls node content only; the
adapter retains positioning, selection, editing, and interaction wrappers.

## Behavioral Contract

### Editor Binding

- `useEditor(editor)` returns a reactive/read-only current `EditorState`.
- It synchronizes immediately on mount, subscribes once, and unsubscribes on
  scope disposal/unmount.
- Switching the editor argument must unsubscribe from the old editor and bind
  to the new one.
- `Mindmap` selects the root only when there is no valid current selection.
- `ready` fires once for the mounted editor.
- `change` fires once per document-version change with the last transaction.
- `selection-change` fires only when the selected ID changes.

### Canvas

- Canvas has `role="application"`, is keyboard-focusable, and uses the same
  `mml-*` CSS contract as the React adapter.
- One transformed viewport contains the grid, SVG edge layer, and HTML node
  layer.
- Wheel zoom is cursor-centered and clamped to 0.1 through 4.0.
- Background left-drag pans; Shift+left-drag performs marquee selection.
- Right-button interaction remains unclaimed.
- Node drag previews positions without an undo entry and commits the selected
  group atomically on mouseup.
- A committed group drag is one undo step.
- Blur/unmount cancels an uncommitted preview and removes global listeners.
- Editing and selected nodes are exempt from viewport culling.
- Selection changes minimally reveal the selected node; `selectToCenter`
  centers it.
- Fit-to-screen passes the real container dimensions to core.
- Global undo/redo works outside form fields and contenteditable regions, and
  is suspended while Tiptap owns text editing.

### Rich Text and Sanitization

- At most one Tiptap editor instance exists at a time.
- Default extensions contain one Link extension configured with
  `openOnClick: false`; no duplicate Link registration.
- Enter and Escape persist current Tiptap JSON through `editor.updateContent`
  before clearing edit mode.
- Click-away persists edits before starting another canvas interaction.
- Idle node HTML is generated with the active extension set and sanitized
  before insertion.
- Allowed tags/attributes and link-scheme/target/rel rules match the React
  adapter. `javascript:` and `data:` URLs, event handlers, style, class, and id
  are stripped from node content.

### Keyboard

Match current canvas behavior:

- Tab adds a child; Shift+Tab promotes.
- Enter adds a sibling except at root.
- Arrow keys navigate visible tree order/parent/first child.
- Delete/Backspace protects root and confirms subtree deletion when required.
- Space/F2 enters editing.
- Escape clears selection when not editing and persists/exits when editing.
- Cmd/Ctrl `+`, `-`, and `0` zoom or fit.
- structural operations relayout in automatic layout modes.

### Outline

- One editor subscription at the outline root; no per-row subscriptions.
- Render a flat visible list ordered by `childOrder`.
- ARIA tree/treeitem metadata includes level, position, set size, expanded,
  selected, and multiselectable semantics.
- Collapsed branches, view-only ephemeral expansion for current selection,
  optional full-text search, and collapse/expand-all behavior match the React
  adapter.
- Roving DOM focus follows Arrow/Home/End navigation.
- Enter selects and returns focus to canvas; Space selects in outline; F2 starts
  editing; root deletion is a no-op.
- HTML drag/drop supports before, after, and inside zones, rejects root sibling
  drops and cycles, and calls core `moveNode` only for valid drops.

### Node Measurement

- Observe rendered `.mml-node[data-node-id]` elements with `ResizeObserver`.
- Debounce reports to `editor.setNodeMeasures`.
- Re-observe nodes after document/render changes and cleanly disconnect on
  unmount.
- Missing `ResizeObserver` in non-browser test environments must not crash the
  package.

## Styling

Ship `@mindmaplib/vue/styles.css` with the same public `mml-*` class names and
CSS variables as `@mindmaplib/react`. The Vue package owns its copy so it does
not depend on or import the React package.

The stylesheet must include the interaction safeguards already required by
MML-B-0010: no native text selection or native image drag during canvas pan or
node drag.

## Tests and TDD Evidence

Before production implementation, add focused Vue tests and record at least one
RED result proving the package/behavior is absent. Port behavior contracts, not
React implementation details.

Minimum focused coverage:

1. package metadata, exports, build output, and publication files;
2. `useEditor` subscription, update, editor switch, and teardown;
3. Mindmap defaults, root selection, event emission, grid/outline options;
4. canvas pan, cursor zoom, fit dimensions, selection, marquee, group drag,
   one-step undo, blur cleanup, and right-button no-op;
5. keyboard add/navigation/delete/edit/zoom and form/editing guards;
6. Tiptap edit persistence on Enter, Escape, and click-away;
7. sanitizer and duplicate-free default extensions;
8. outline collapse/search/roving focus/drag-drop/cycle prevention;
9. ResizeObserver measurement and cleanup;
10. boundary rules preventing Vue/Core/React/demo layer leaks.

Coverage threshold: at least 80% lines for Vue production sources, consistent
with repository CI.

Browser E2E through `demo/` is explicitly excluded. The package must instead
receive a direct jsdom smoke/integration test mounting `Mindmap` with a real
`MindmapEditor`.

## Verification

Use Node 22 from `/opt/homebrew/opt/node@22/bin` on the Mac worktree.

Required commands:

```bash
pnpm install --frozen-lockfile
pnpm --filter @mindmaplib/vue test
pnpm --filter @mindmaplib/vue typecheck
pnpm --filter @mindmaplib/vue build
pnpm test:coverage
pnpm run ci
pnpm build
git diff --check
git status --short
```

Also inspect the packed Vue package without publishing and confirm it contains
only the declared files and working root/style exports.

Final changed-file allowlist verification:

```bash
git diff --name-only origin/main...HEAD
```

It must contain no `demo/` or `packages/react/` paths.

## Changeset

Add one minor Changeset for `@mindmaplib/vue` describing the initial Vue 3
adapter release. Do not version core or React unless their public production
code actually changes; such a change requires explicit scope review first.

## Acceptance Criteria

- `@mindmaplib/vue` mounts against a real `MindmapEditor` and supports the
  requested canvas, rich-text, keyboard, outline, and measurement behavior.
- Vue API is typed, Vue-native, and documented with an install/quick-start
  example.
- Core remains DOM/framework-free and its existing tests stay green.
- React production code and tests are unchanged and stay green.
- Demo has zero changed files.
- Vue package builds to ESM plus declarations and exports its stylesheet.
- Vue line coverage is at least 80%.
- Repository full gate, build, coverage, and package-boundary checks pass.
- Initial-release Changeset exists; no manual publish occurs.
- The actual diff is reviewable and limited to this spec.

## Changelog

- 1.0.0+backlog.0012: Accepted initial Vue 3 adapter contract with strict demo
  exclusion and React behavioral parity.
