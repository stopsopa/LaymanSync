# Suggested changes - LaymanSyncBulk

Analysis date: 2026-12-09, branch `multiple`, commit `629932b`.

## What the app does

LaymanSyncBulk is an Electron + React + Vite desktop GUI on top of a bundled `rclone` binary (v1.73.0, downloaded by `electron/download-bins.sh`). It is the "bulk" variant of LaymanSync:

1. **Step 1 "Configure"** - the user picks or creates a `.json` config file. The path is remembered in `<userData>/last-config-path.json`.
2. **Step 2 "Execute"** - the config file is a JSON array of `{ source, target, delete }` entries. Each entry is rendered as a card (`RowCRUDComponent`) where source/destination can be set by click or drag & drop, "delete" switches `rclone copy` to `rclone sync`, and cards can be reordered. Every edit is written straight back to the JSON file.
3. **Start Sync** - the renderer loops over the entries one by one (`renderer/tools/driveCompressionMultiple.ts`), sends `sync:start` over IPC, the main process spawns rclone via `electron/src/tools/driveCompression.ts` and streams `sync:progress` / `sync:log` / `sync:end` back, per row.

Process layout: `electron/src/main/main.ts` (window + IPC), `electron/src/preload/preload.ts` (`window.electronAPI`), `electron/src/renderer` (UI), `electron/src/tools` (rclone wrapper, unit tested, declared frozen in `PLAN.md`).

## How to read this file

- Items are listed **in the order I recommend addressing them**: data-loss and crash bugs first (small, isolated fixes), then safety of destructive runs, then correctness of progress/logs, then hardening, then cleanup and docs.
- IDs (`SC-01` ...) are stable. Do not renumber when items are solved.
- Items that are solved or put aside are moved (table row + full section) to [SUGGESTED_CHANGES_DONE.md](SUGGESTED_CHANGES_DONE.md). Moved so far: SC-01 .. SC-19 (all).
- "Frozen dir" means the fix touches `electron/src/tools`, which `PLAN.md` says must not be modified. Those items need your explicit go-ahead.
- "Verified" column: **run** = reproduced by executing code, **read** = found by reading the code, not executed.

**All items of this analysis (SC-01 .. SC-19) are solved and moved to the done file. Nothing is open here.**
Open questions which came up on the way are collected at the top of [SUGGESTED_CHANGES_DONE.md](SUGGESTED_CHANGES_DONE.md).

State on 2026-12-10:

- Unit tests: `/bin/bash ts.sh --test` -> 62 pass, 0 fail.
- End to end: `xx e2e` -> 81 checks in 13 scenarios.
- Lint: `xx lint` -> 0 errors, 0 warnings (warnings fail it too). Runs in the pipeline.

## Table of contents (recommended order)

| # | ID | Title | Severity | Effort | Verified | Frozen dir | Short description |
|---|----|-------|----------|--------|----------|------------|-------------------|

Effort: S = under an hour, M = a few hours.


(no open items)
