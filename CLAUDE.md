# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Ripple (package name `Ripple`) is a dark-themed, node-based roadmap/mindmap editor. Nodes are drawn as circles on an SVG canvas, nested in a parent-child hierarchy where a parent visually "absorbs" its children (collapse/expand plays a merge/absorb animation rather than a simple show/hide).

## Commands

```bash
npm run dev       # vite dev server, fixed port 5175 (strictPort — fails if taken instead of picking another port)
npm run build      # tsc -b && vite build
npm run lint        # oxlint
npm run preview     # preview a production build
```

No test runner is configured in this repo.

## Architecture

### State: three Zustand stores, no React Context

- **`src/store/roadmapStore.ts`** — the node graph itself: `nodes: Record<id, RoadmapNode>` + `rootIds`. Persisted to `localStorage` under `ripple-roadmap` (`nodes`/`rootIds` plus the page fields below, via `partialize`). Owns undo/redo as an explicit `past`/`future` snapshot stack.
  - Pages live here too: `pages` (every page, a tree via `parentId`, listed in `Sidebar.tsx`), `openPageIds` (the subset open as title-bar tabs) and `activePageId`. `nodes`/`rootIds`/`past`/`future` always belong to the active page, so nothing outside the store needs to know about pages; `addPage`/`openPage`/`closeTab`/`deletePage` move the outgoing page's data into `inactivePages` (persisted) and its undo stack + pan/zoom into `pageSessions` (in-memory only). Closing a tab keeps the page; only `deletePage` (sidebar) removes it, along with its sub-pages. `App.tsx` renders `<Canvas key={activePageId} />` so per-page UI state resets on switch.
- **`src/store/settingsStore.ts`** — UI/behavior toggles (edge visibility, arrangement mode, connect mode, `rigidDragFormation`, size scales). Persisted whole under `ripple-settings`.
- **`src/store/viewportStore.ts`** — pan/zoom plus a `pendingCommand` mailbox (`ViewportCommand` union: `zoom-in` | `zoom-out` | `reset` | `center-root` | `collapse-all` | `expand-all`). Toolbar buttons call `requestCommand(...)`; `Canvas.tsx` has a `useEffect` that watches `pendingCommand`, runs the effect, then calls `clearCommand()`. This is how the toolbar (outside the SVG) triggers imperative canvas behavior (like animations) without prop drilling.

`roadmapStore` reads `useSettingsStore.getState()` directly inside its own actions (e.g. `moveNode` checks `rigidDragFormation`) — cross-store reads happen via `getState()`, not hooks, since these are plain action functions.

### Undo/redo: checkpoint + bare-setter pattern

Most mutating actions call an internal `pushHistory(state)` and are one history step per call. But some interactions fire many state updates per user gesture (dragging, a color-slider drag, an animated multi-node collapse/expand sequence) — pushing history on every call would make undo only step back 1px or one animation frame at a time. For those, the store exposes a **bare setter that does not touch history** (`moveNode`, `setNodeCollapsed`, `setNodeStyle`) alongside `checkpoint()`, which snapshots current state into `past` on demand. Callers must call `checkpoint()` once at the *start* of the gesture, then use the bare setter for every subsequent update in that gesture — this makes the whole gesture undo as a single step. Follow this pattern for any new multi-step-per-gesture mutation instead of adding a new ad hoc history mechanism.

### Node arrangement modes

`settingsStore.nodeArrangement` is `'free'` (nodes can be placed anywhere) or `'aligned'` (children are clamped to stay near their parent). In `Canvas.tsx`, `alignedPositions` (a `useMemo`) computes clamped positions via `clampNearParent()` plus a pairwise overlap-avoidance pass; `clampNearParent`/`pushAwayOverlapping`/`collectDescendantsWithDepth` are module-level helpers above the `Canvas` component, not store logic.

Dragging a parent node: if `rigidDragFormation` (settings toggle) is on, or the node is collapsed, the entire subtree translates by the exact same `(dx, dy)` as the dragged node — it does not re-flow along connecting lines. This is implemented in `roadmapStore.moveNode` (translating descendant positions) and mirrored in `Canvas.tsx`'s overlap-push logic (`grabbedSubtreeIds` / `draggedSubtreeIds` are excluded from collision checks so the rigidly-moving subtree isn't treated as an obstacle to itself).

### Collapse/expand animation

`startMergeTransition(parentId, direction, onDone?)` in `Canvas.tsx` drives the absorb/merge visual for a single parent; it defaults to calling `toggleCollapsed(parentId)` on completion but accepts an `onDone` callback so it can be chained. `runCollapseAll()`/`runExpandAll()` reuse it to sequence the animation across every root (collapse cascades naturally via `collectDescendantsWithDepth`, which stops descending into an already-collapsed node; expand uses a BFS queue since expanding a node only reveals one level at a time). Both bulk operations use `setNodeCollapsed` (bare setter) per step plus a single `checkpoint()`/`setAllCollapsed()` so the whole bulk animation is one undo step.

### Node visual properties

`src/types/roadmap.ts` defines `RoadmapNode` and the color-blending math: `colorLevel` (1-5) is not CSS opacity — `resolveNodeRenderColor()` pre-mixes `fillColor` with `CANVAS_BACKGROUND_COLOR` into a solid hex color per `COLOR_LEVEL_BLEND_RATIO`, so overlapping nodes never show through each other. `sizeLevel` (1-3) doubles as hierarchy depth (parents always have a strictly larger `sizeLevel` than children) and determines rendered diameter via `SIZE_LEVEL_DIAMETER`.

`src/types/progress.ts`'s `getNodeProgress()` computes a node's completion % from *all leaf descendants* in its subtree (not direct children), so subtrees with more descendants weight the parent's progress more.

### Editing UI

Right-clicking a node (`handleNodeContextMenu` in `Canvas.tsx`) opens `NodeContextMenu.tsx`: copy / paste / rename / edit / delete. "Edit" opens `NodeEditPanel.tsx` (fill color + color-level slider only — no shape or border editing) anchored near the node; edits go through `setNodeStyle` using the checkpoint-once-per-session pattern (`editPanelCheckpointedRef`) described above.

Most Korean in-code comments describe *why*, not *what* — keep that convention when editing nearby code rather than translating or removing them.
