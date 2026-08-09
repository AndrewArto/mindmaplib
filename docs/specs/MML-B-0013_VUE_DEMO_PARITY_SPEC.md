# Vue Demo Parity Specification

Status: accepted.
Date: 2026-08-09.
Owner: Andrew Arto.
Spec-ID: MML-B-0013.
Spec-Version: 1.0.0.
Backlog lane: backlog.
Depends-on: MML-B-0006, MML-B-0012, MML-U-0001.
Supersedes: none.
Split-into: none.
Process: SDLC.md, AGENTS.md, docs/runbooks/DEVELOPMENT_PROCESS.md.

## Request

Extend the existing public demo at `mapdemo.tripleadigital.io` so developers can
switch between the official React and Vue 3 adapters on two accessible tabs.
Both tabs must expose identical demo functionality while using the same
framework-agnostic `MindmapEditor` instance and the real public package exports.

## Product Context

- Intended users: developers evaluating mindmaplib for React or Vue 3 products.
- Stage: early public open-source release under MIT.
- Deployment topology: one Cloudflare Pages demo, one React-owned application
  shell, and one shared anonymous D1 backend.
- Existing packages: `@mindmaplib/core`, `@mindmaplib/react`, and
  `@mindmaplib/vue` `0.1.0`.
- Current demo: the shell, D1 session management, toolbar, developer panel,
  import/export, themes, and keyboard overlay are implemented in React.
- Direct irreversible risks: none. The task does not change D1 schema,
  authentication, package publishing, or public library data contracts.

## Confirmed Product Decisions

1. Keep one common React shell. The framework tabs switch only the rendered
   mindmap adapter.
2. React and Vue receive the same `MindmapEditor` instance. Document state,
   selected nodes, viewport, layout, undo/redo history, active D1 session, and
   toolbar state survive framework switches.
3. The developer panel follows the active framework: heading, npm command,
   package link, example label, example source, and rendered adapter all change
   together.
4. If a node is in active rich-text editing when the user switches framework,
   the current adapter commits the edit before unmounting. This task does not
   add a public cancel-edit API or modify either adapter package.
5. Framework selection is represented by the URL query
   `framework=react|vue`. React is the default. Browser Back and Forward restore
   the selected framework without a page reload.
6. The visible React/Vue tabs sit inside the developer panel beside the heading.
7. The default architecture sample contains parallel React adapter and Vue
   adapter branches.

## Goals

1. Let a visitor compare the React and Vue adapters on the same document and in
   the same application context.
2. Prove that `@mindmaplib/vue` works as an external demo dependency through its
   public component and stylesheet exports.
3. Preserve every existing demo capability on both tabs:
   - D1 session list, load, create, rename, duplicate, delete, and autosave;
   - canvas and synchronized outline;
   - rich-text editing;
   - selection, marquee selection, group drag, pan, zoom, and fit-to-screen;
   - keyboard navigation and shortcuts;
   - layout switching, outline toggle, undo/redo, import/export, themes, and
     responsive behavior.
4. Keep the implementation limited to the private demo and repository wiring.
5. Preserve the existing Cloudflare Pages project, domain, D1 schema, routes,
   and deployment mechanism.

## Non-Goals

- Rewriting the shell, toolbar, sidebar, persistence, or developer panel in Vue.
- Two independent applications, two editors, two documents, or two D1 stores.
- Separate React and Vue routes or deployments.
- Simultaneously rendering both adapters.
- Changes to `packages/core/**`, `packages/react/**`, or `packages/vue/**`.
- New public adapter APIs, package releases, or Changesets.
- Refactoring the adapters into a shared UI package.
- Authentication, analytics, telemetry, collaboration, SSR, or mobile/touch
  adapter work.
- D1 migrations, API contract changes, or a new Cloudflare project.

## Compatibility with Existing Specs

This spec extends `MML-U-0001` and replaces its React-only developer-panel
presentation with framework-selected React/Vue content. The React tab must keep
the existing React strings, links, command, and example behavior. All other
requirements from `MML-U-0001`, including accessibility, D1 disclosure,
responsive layout, clipboard behavior, and warning-free browser operation,
remain in force.

`MML-B-0012` remains the source of truth for Vue adapter behavior. This demo
must consume that package through public exports and must not patch or deep
import its implementation.

## Architecture

### Common React shell

`demo/src/App.tsx` remains the owner of:

- the stable `MindmapEditor` instance;
- one framework-neutral editor subscription that drives autosave;
- `D1Store`, sessions, conflict and error state;
- toolbar and document actions;
- theme, outline visibility, layout, responsive outline width, and shortcuts;
- developer-panel presentation and framework selection.

The shell renders exactly one adapter branch at a time:

- React: the existing `@mindmaplib/react` `Mindmap` component.
- Vue: a narrow React-to-Vue host that mounts the `@mindmaplib/vue` `Mindmap`
  component into a React-owned DOM element.

The shell must not duplicate persistence or toolbar logic by framework.

### Vue host bridge

Add a focused bridge, expected at `demo/src/VueMindmapHost.tsx`, with these
properties:

1. It imports `createApp`, `h`, and only the minimum required reactivity or
   lifecycle APIs from `vue`.
2. It imports `Mindmap` only from `@mindmaplib/vue`, never from package source
   paths.
3. It mounts one Vue application when the Vue tab becomes active and unmounts
   it when the Vue tab is left, the editor changes, or the React host unmounts.
4. It passes the same values used by the React branch:
   - `editor`;
   - `showOutline`;
   - `layoutMode`;
   - `outlineWidth`;
   - `gridType="dots"`;
   - `className="demo-mindmap"`.
5. Prop changes update the mounted Vue component without recreating the
   `MindmapEditor` or remounting the Vue application on every React render.
6. Cleanup is idempotent under React StrictMode and leaves no Vue app,
   subscriptions, global listeners, or detached DOM nodes behind.
7. The bridge contains no business logic, D1 calls, editor actions, adapter
   event persistence, or behavior copied from either package.

The implementation may use a small reactive bridge object or an equivalent
Vue-native render wrapper. It must not add Vue SFC compilation or a second demo
application.

### Framework-neutral editor subscription

Autosave and focused-node persistence are shell responsibilities, not adapter
lifecycle responsibilities. Move the autosave trigger from the React
`Mindmap.onChange` callback to one subscription on the shared `MindmapEditor`.
The subscription must:

- track document ID and version and schedule one save only when either changes;
- preserve the existing debounce, conflict, retry, cancellation, and stale-editor
  guards;
- keep the existing focused-node persistence on selection changes;
- ignore viewport, layout-only, selection-only, and editing-mode-only updates for
  autosave;
- bind once per editor and unsubscribe on editor replacement or shell unmount.

Neither adapter branch should be the authoritative D1 save source. This is
required because a rich-text commit can occur during adapter unmount, after an
adapter-level change callback can safely drive shell persistence.

### Adapter styles

The demo must consume both public stylesheet exports:

- `@mindmaplib/react/styles.css`
- `@mindmaplib/vue/styles.css`

Both adapters intentionally use the same public `mml-*` class and CSS variable
contract. Loading both exports globally is acceptable for this demo; do not copy
adapter CSS into `demo/src/style.css` and do not import physical package files.

### Package and boundary wiring

Update repository wiring so the demo is a first-class consumer of Vue:

- `demo/package.json` declares `@mindmaplib/vue: workspace:*` and a compatible
  Vue 3 runtime dependency.
- Demo and browser build commands build Core, React, and Vue before Vite.
- `scripts/check-package-boundaries.mjs` requires the demo to consume Vue via
  `workspace:*`.
- `.dependency-cruiser.cjs` treats Vue exactly like Core and React for demo
  public-export boundaries, including the allowed stylesheet export.
- Build configuration must not introduce source aliases or physical package
  paths.
- `pnpm-lock.yaml` is updated only through the repository package manager.

## Functional Requirements

### Framework tab state

Define one closed framework type: `react | vue`.

- Missing `framework` defaults to React.
- `framework=react` selects React.
- `framework=vue` selects Vue.
- Unknown or repeated values fail safely to React and never crash rendering.
- User tab selection uses `history.pushState` and preserves `id` plus any other
  existing query parameters.
- Selecting the already active tab does not add a history entry.
- `popstate` updates the active framework without reloading the page.
- Existing session URL updates continue to preserve the framework parameter.
- Listener registration and cleanup are safe under StrictMode.

URL parsing and mutation should live in a small testable module, expected at
`demo/src/framework.ts`, rather than being interleaved with D1 lifecycle code.

### Accessible tabs

The developer panel contains a visible tab list beside the heading:

- tab labels: `React` and `Vue 3`;
- one active tab at a time;
- correct `tablist`, `tab`, and `tabpanel` semantics;
- `aria-selected`, `aria-controls`, and labelled panel relationships;
- roving `tabIndex`;
- Left/Right Arrow, Home, and End select or focus tabs according to the chosen
  standard tab interaction model;
- pointer activation and keyboard activation use the same framework-selection
  path;
- focus remains predictable after browser Back/Forward.

The controls must fit the existing desktop and mobile developer-panel layouts
without horizontal document overflow or hiding the editor below the initial
mobile viewport.

### Shared editor identity and state

A framework switch must not create or load a new document or editor.

The following survive the switch unchanged, except for a rich-text commit that
is explicitly in progress:

- `MindmapEditor` object identity;
- document ID and active D1 session ID;
- document content and version;
- primary and multi-selection;
- viewport x/y/zoom;
- layout mode;
- node measures where still valid;
- undo and redo history;
- outline visibility and width;
- theme, sidebar state, save status, and current URL `id`.

When no node is being edited, switching tabs must not create a transaction,
increment the document version, schedule a D1 save, or change undo/redo depth.

### Active rich-text edit during a switch

The current adapter already persists Tiptap content during its exit/unmount
lifecycle. The demo must use that existing behavior.

When switching framework while a node is being edited:

1. The old adapter commits the current Tiptap JSON to the shared editor before
   its editing component is destroyed.
2. Editing mode ends.
3. The new adapter mounts against the updated shared editor.
4. The committed text is visible on the new tab.
5. Exactly one document change is emitted for the edit, with the normal
   autosave path; the framework change itself emits no extra document change.
6. The demo must not monkey-patch editor methods, inspect Tiptap internals, or
   add adapter-specific cancellation hooks.

### Framework-dependent developer panel

Use one typed configuration source for framework-specific presentation.

React tab:

- heading: `Embeddable rich-text mind maps for React`;
- install command: `npm install @mindmaplib/core @mindmaplib/react`;
- package link label: `View React package`;
- package URL: `https://www.npmjs.com/package/@mindmaplib/react`;
- example toggle: `View React example` / `Hide React example`;
- the current minimal React example remains valid and keeps a stable editor and
  explicit host height.

Vue tab:

- heading: `Embeddable rich-text mind maps for Vue 3`;
- install command: `npm install @mindmaplib/core @mindmaplib/vue`;
- package link label: `View Vue package`;
- package URL: `https://www.npmjs.com/package/@mindmaplib/vue`;
- example toggle: `View Vue example` / `Hide Vue example`;
- the example uses Vue 3 `<script setup lang="ts">`, creates one stable
  `MindmapEditor`, imports `Mindmap` and `@mindmaplib/vue/styles.css`, and gives
  the host an explicit height.

Shared content remains framework-neutral:

- `One tree. Two editing surfaces.`
- the existing persistence and MIT summary;
- GitHub link;
- Core package link;
- anonymous D1 disclosure.

Switching framework updates all framework-specific content atomically. If the
example disclosure is open, it remains open and immediately displays the new
framework example. Clipboard status resets on a framework switch so a stale
success message is not associated with the new command. Copy always writes the
currently visible exact install command.

### Default architecture sample

Update `createSampleDoc()` so the root has parallel official adapter branches:

- `React adapter` linking to `@mindmaplib/react` on npm;
- `Vue adapter` linking to `@mindmaplib/vue` on npm.

Each branch demonstrates the same capabilities: Canvas, synchronized outline,
rich-text nodes, and keyboard navigation. Core, layouts, integration, business
samples, rich-text marks, and host-owned persistence remain present.

This changes only newly generated samples. Do not migrate or rewrite existing
D1 documents.

### Functional parity matrix

Automated browser verification must exercise representative behavior on both
framework tabs, not merely assert that a canvas element exists.

For React and Vue, verify at minimum:

- canvas and outline render against the same sample;
- outline selection returns focus to the canvas;
- F2 or double-click starts rich-text editing and Enter commits it;
- committed content survives a switch to the other framework;
- layout buttons, zoom, fit-to-screen, undo, redo, and outline toggle operate;
- toolbar add/delete actions and keyboard navigation operate through the shared
  editor;
- D1 autosave receives edits from both adapters;
- import/export and session actions remain available;
- light/dark themes and responsive geometry remain usable;
- no unexpected `console.warn`, `console.error`, or `pageerror` occurs.

Do not duplicate the entire existing browser suite by framework. Add one focused
cross-framework parity flow and parameterize only the representative adapter
interactions needed to prove the bridge.

## Expected Changed Files

Expected production/configuration scope:

- `demo/package.json`
- `demo/src/App.tsx`
- `demo/src/main.tsx`
- `demo/src/VueMindmapHost.tsx` (new)
- `demo/src/framework.ts` (new)
- `demo/src/sample.ts`
- `demo/src/style.css`
- `package.json`
- `pnpm-lock.yaml`
- `playwright.config.ts`
- `.dependency-cruiser.cjs`
- `scripts/check-package-boundaries.mjs`

Expected test scope:

- `demo/tests/App.test.tsx`
- `demo/tests/sample.test.ts`
- `demo/tests/framework.test.ts` (new)
- focused Vue host tests if required for lifecycle isolation;
- `demo/tests/browser/demo-developer.spec.ts`
- one focused cross-framework browser spec or an appropriately bounded
  extension of existing browser specs.

Files under `packages/core/**`, `packages/react/**`, and `packages/vue/**` are a
hard no-change boundary for this task. A discovered adapter defect must be
reported and handled under a separate spec rather than patched from the demo.

## TDD and Test Plan

Implementation follows vertical RED-GREEN slices.

### Slice 1: URL state and accessible tabs

Add failing tests for:

- parsing missing, React, Vue, invalid, and repeated framework values;
- preserving `id` and unrelated query parameters;
- pushState without reload or duplicate same-tab entries;
- Back/Forward via `popstate`;
- tab semantics and keyboard interaction.

Implement only the framework-state module and tab UI needed to pass.

### Slice 2: Framework-dependent developer content

Add failing tests for exact React/Vue headings, commands, links, examples,
clipboard values, open disclosure behavior, and stale status reset. Implement a
single typed framework configuration source.

### Slice 3: Vue host and shared editor

Add a failing jsdom integration test that activates Vue and mounts the real
`@mindmaplib/vue` `Mindmap` against a real `MindmapEditor`. Verify public-export
consumption, canvas/outline rendering, shared-editor updates, reactive prop
updates, and idempotent unmount. Then implement the bridge.

### Slice 4: Cross-framework behavior

Add browser tests proving:

- one editor/document across switches;
- committed React edits appear in Vue and committed Vue edits appear in React;
- an in-progress edit is committed once during a switch;
- a switch with no active edit does not create a document transaction or D1
  save;
- representative toolbar, keyboard, outline, theme, and responsive behavior on
  both tabs;
- browser history restores the adapter;
- clean browser console.

### Slice 5: Sample and build boundaries

Add failing sample and boundary tests before updating the sample, manifests,
build commands, dependency-cruiser rules, custom boundary checker, and lockfile.

## Verification

Use Node 22 from `/opt/homebrew/opt/node@22/bin` on the real Mac worktree.

Required focused commands:

```bash
pnpm install --frozen-lockfile
pnpm --filter @mindmaplib/demo typecheck
pnpm test -- demo/tests/framework.test.ts
pnpm test -- demo/tests/App.test.tsx
pnpm test -- demo/tests/sample.test.ts
pnpm --filter @mindmaplib/vue test
pnpm --filter @mindmaplib/react test
pnpm --filter @mindmaplib/demo build
pnpm test:browser
```

Required repository gates:

```bash
pnpm run ci
pnpm test:coverage
pnpm build
pnpm check-boundaries
git diff --check
git status --short
git diff --name-only origin/main...HEAD
```

The final changed-file list must contain no path under `packages/core/`,
`packages/react/`, or `packages/vue/`.

Browser evidence must include screenshots of React and Vue tabs at desktop
width and at least one supported mobile width. Capture actual console/page error
results rather than relying only on DOM assertions.

## Changeset and Publication

No Changeset is required because only the private demo and repository wiring
change. Do not publish Core, React, or Vue packages. If implementation reveals a
required public package change, stop and write a separate package spec with its
own tests, review, and Changeset.

## Deployment and Rollback

- Deployment target remains the existing Cloudflare Pages project
  `mindmaplib-demo` at `mapdemo.tripleadigital.io`.
- No domain, D1 binding, route, API, migration, or provider change is allowed.
- This spec does not itself authorize a deployment. Deploy only after the
  implementation PR is reviewed, merged, green, and separately approved under
  the existing runbook.
- Rollback uses the previous Cloudflare Pages deployment. No data rollback is
  required because the schema and persisted document format do not change.

## Acceptance Criteria

1. The developer panel contains accessible React and Vue 3 tabs beside the
   heading.
2. React is the default; `?framework=vue` opens Vue; tab clicks preserve other
   query parameters; Back/Forward switches framework without reload.
3. The active tab atomically controls heading, install command, package link,
   example labels/source, and rendered adapter.
4. Both branches use one stable `MindmapEditor` and one active D1 session.
5. Selection, viewport, layout, undo/redo, toolbar state, theme, outline state,
   and document content survive framework switches.
6. Switching with no active rich-text edit creates no transaction, undo entry,
   document version increment, or D1 save.
7. Switching during rich-text editing commits the edit once before unmount; the
   new adapter shows the committed content and autosave follows the existing
   path exactly once.
8. React and Vue each support the representative canvas, outline, editing,
   keyboard, layout, pan/zoom, fit, undo/redo, import/export, and D1 workflows
   covered by the parity tests.
9. The Vue branch consumes `@mindmaplib/vue` and its stylesheet only through
   declared public package exports.
10. The default architecture sample shows equivalent React and Vue adapter
    branches without rewriting existing D1 documents.
11. Existing React behavior and tests remain green; Vue package tests remain
    green; no adapter or Core source changes are present.
12. Desktop and mobile layouts remain usable, accessible, and free of document
    horizontal overflow.
13. Representative React/Vue browser flows produce no unexpected warnings,
    console errors, or page errors.
14. `pnpm run ci`, coverage, full build, boundary checks, and Playwright all
    pass with real recorded output.
15. The implementation requires no Changeset, package publish, D1 migration, or
    new deployment target.

## Changelog

- 1.0.0: Accepted by the owner for implementation.
- 0.1.0+backlog.0013: Initial draft for one shared-shell React/Vue demo with URL
  tabs, shared editor state, dynamic developer content, and cross-framework
  parity verification.
