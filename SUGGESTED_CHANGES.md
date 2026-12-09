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
- "Frozen dir" means the fix touches `electron/src/tools`, which `PLAN.md` says must not be modified. Those items need your explicit go-ahead.
- "Verified" column: **run** = reproduced by executing code, **read** = found by reading the code, not executed.

Current baseline, measured during the analysis:

- Unit tests: `/bin/bash ts.sh --test` -> 23 pass, 0 fail.
- Lint: `cd electron && npx eslint .` -> 49 errors, 2 warnings (not run in CI).
- Local `electron/node_modules` is stale (`clsx` is in `package-lock.json` but not installed) - run `/bin/bash electron/install.sh` before building.

## Table of contents (recommended order)

| # | ID | Title | Severity | Effort | Verified | Frozen dir | Short description |
|---|----|-------|----------|--------|----------|------------|-------------------|
| 1 | [SC-01](#sc-01) | Folder dropped next to a dropzone corrupts the config | Critical | S | run | no | Dropping a folder on a card outside the dropzone deletes the first entry, writes `null` into the config and crashes the UI on every start. |
| 2 | [SC-02](#sc-02) | Config file content is never validated | Critical | M | read | no | Any `.json` that is not an array of entries crashes the app permanently (path is persisted) and a foreign JSON file can be overwritten. |
| 3 | [SC-03](#sc-03) | Row results stick to the wrong rows after editing | High | S | read | no | Progress/log/error state is keyed by index; add, remove or reorder after a run shows results on the wrong entry. |
| 4 | [SC-04](#sc-04) | No pre-flight validation before Start | High | M | read | no | Start is enabled with empty rows, missing folders, identical or overlapping source/target. |
| 5 | [SC-05](#sc-05) | No confirmation before a destructive (delete) run | High | S | read | no | `rclone sync` jobs start with one click; the only warning is a hover popover. |
| 6 | [SC-06](#sc-06) | rclone cannot be stopped and survives closing the app | High | M | read | yes | No Stop button; closing the window leaves rclone running in the background and main can throw on a destroyed window. |
| 7 | [SC-07](#sc-07) | Progress bar and logs freeze during large files | High | M | run | yes | With `-P` rclone prints stats without newlines, so nothing reaches the UI until a file finishes. |
| 8 | [SC-08](#sc-08) | Logs grow without limit and slow the UI | Medium | S | read | no | Whole log array is copied on every chunk and rendered as one string; main keeps all logs too. |
| 9 | [SC-09](#sc-09) | Errors are shown in developer language, no batch summary | Medium | M | read | no | Messages like `generateRcloneParams.ts error: ENOENT...`; only exit code 7 is translated; "Execute" shows a tick even when rows failed. |
| 10 | [SC-10](#sc-10) | Config write failures are silent, new config is not created | Medium | S | read | no | A failed write looks like a UI that ignores clicks; "Create New" does not create the file and is forgotten on restart. |
| 11 | [SC-11](#sc-11) | Windows paths skip validation | Medium | S | read | yes | `C:\...` contains a colon and is treated as an rclone remote, so no checks run on Windows. |
| 12 | [SC-12](#sc-12) | Unused remote script loaded from a CDN | Medium | S | read | no | `index.html` loads the Ace editor loader pointing at cdnjs; nothing uses it. |
| 13 | [SC-13](#sc-13) | Electron security hardening | Medium | M | read | no | `webSecurity: false`, sandbox disabled, IPC that reads/writes any path, unchecked `openExternal`, `exec` with a string, no CSP. |
| 14 | [SC-14](#sc-14) | Dead code and leftovers from WebMCompressor / single mode | Low | M | read | no | About 15 unused components, ffmpeg dependencies and types, `setup.json`, a 518 KB image, stray root files. |
| 15 | [SC-15](#sc-15) | Lint is red and not part of CI | Low | M | run | partly | 49 ESLint errors; pipeline runs tests and build only; duplicated `window.electronAPI` typings. |
| 16 | [SC-16](#sc-16) | No tests for renderer/main logic | Low | M | read | no | Only the frozen tools are tested; the logic behind SC-01..04 has none. |
| 17 | [SC-17](#sc-17) | Dry-run preview (feature) | Low | S | read | no | Tools already support `DRY_RUN`; expose it as a "Preview" action. |
| 18 | [SC-18](#sc-18) | Docs and packaging metadata out of date | Low | S | read | no | README describes single-pair mode, config format undocumented, mac category is "video", "Reveal in Finder" on Windows. |
| 19 | [SC-19](#sc-19) | Small robustness items | Low | S | read | partly | Final progress condition inverted, timers not cleared, no single-instance lock, noisy CLI entry in tools. |

Effort: S = under an hour, M = a few hours.

---

## Detailed descriptions

<a id="sc-01"></a>
### SC-01 - Folder dropped next to a dropzone corrupts the config

**Severity:** Critical (data loss + permanent crash) | **Where:** `electron/src/renderer/components/RowCRUDComponent.tsx:82-101`, `electron/src/renderer/components/LogicComponent.tsx:49-56`

**Problem.** The whole card is a drop target for row reordering. `handleDragOver` calls `preventDefault()` for every drag, so the card also accepts a folder dragged from Finder. `DropzoneDirectory` stops propagation only when the drop lands exactly on the dropzone. If the user misses it (label, progress bar, gap between rows), the card's `handleDrop` runs:

```ts
const dragIndex = parseInt(e.dataTransfer.getData("drag-index"), 10); // "" -> NaN
if (dragIndex !== index) onMove(dragIndex, index);                    // NaN !== index -> true
```

`handleMoveItem(NaN, index)` then does `data[NaN]` (undefined), `splice(NaN, 1)` (NaN is treated as 0, so the **first entry is removed**) and `splice(index, 0, undefined)`. `JSON.stringify` writes that as `null` into the user's config file. On the next render `item.source` is read from `null`, React unmounts the tree (white window), and because the config path is restored on start, the app is broken on every launch until the JSON is fixed by hand.

Reproduced the array result in Node: `[1,2,3]` -> `[2,null,3]`.

**Fix.**

1. Use a dedicated drag type and ignore everything else, in `RowCRUDComponent.tsx`:
   ```ts
   const ROW_DND_TYPE = "application/x-laymansync-row";

   // handleDragStart
   e.dataTransfer.setData(ROW_DND_TYPE, index.toString());

   // handleDragOver - only claim the drag when it is a row reorder
   if (isSyncing || !e.dataTransfer.types.includes(ROW_DND_TYPE)) return;
   e.preventDefault();

   // handleDrop
   if (isSyncing || !e.dataTransfer.types.includes(ROW_DND_TYPE)) return;
   e.preventDefault();
   setIsDraggingOver(false);
   const dragIndex = Number.parseInt(e.dataTransfer.getData(ROW_DND_TYPE), 10);
   if (!Number.isInteger(dragIndex) || dragIndex === index) return;
   onMove(dragIndex, index);
   ```
2. Defend the reducer too, in `LogicComponent.tsx` `handleMoveItem`: return early unless both indexes are integers within `0..data.length-1`.
3. Optional: add a window-level `dragover`/`drop` `preventDefault()` so a file dropped on empty window space cannot navigate the window away from the app.

**Verify.** Drag a folder from Finder onto a card's label and onto the progress bar: nothing changes and the config file is untouched. Drag a row by its handle: reorder still works.

---

<a id="sc-02"></a>
### SC-02 - Config file content is never validated

**Severity:** Critical | **Where:** `electron/src/renderer/tools/ConfigManager.ts:14-32, 76-81, 131`, `electron/src/renderer/components/LogicComponent.tsx:33, 82-96`, `electron/src/renderer/components/ConfigFile.tsx:12-16`

**Problem.** `ConfigManager.get()` returns whatever `JSON.parse` produced. The only check anywhere is the `.json` extension.

- If the file holds an object (`{}`), a string, or an array with a `null`/non-object element, `data.map(...)` / `item.source` throws during render. There is no error boundary, so the window goes blank.
- `initPersistentState` restores the last path when the file merely parses to something truthy, so the crash repeats on every start.
- Pick an unrelated array-shaped JSON file by mistake, press "Add New Entry" or edit a field, and `setConfig` **overwrites that file** with the app's format.
- `handleUpdateItem(index, updates: any)` spreads whatever it gets, so extra keys from a hand-edited file are kept silently (fine) but wrong types (`"delete": "yes"`) are used as-is.

**Fix.**

1. Add a pure validator, e.g. `electron/src/renderer/tools/validateConfig.ts`:
   ```ts
   import type { MainOptionalTypes } from "../../tools/commonTypes";

   export type ConfigLoad =
     | { ok: true; data: MainOptionalTypes[] }
     | { ok: false; reason: string };

   export function validateConfig(raw: unknown): ConfigLoad {
     if (raw === null || raw === undefined) return { ok: true, data: [] }; // new / empty file
     if (!Array.isArray(raw)) return { ok: false, reason: "Config must be a JSON array of entries." };
     for (const [i, e] of raw.entries()) {
       if (typeof e !== "object" || e === null || Array.isArray(e))
         return { ok: false, reason: `Entry ${i + 1} is not an object.` };
       for (const k of ["source", "target"] as const)
         if (e[k] !== undefined && typeof e[k] !== "string")
           return { ok: false, reason: `Entry ${i + 1}: "${k}" must be a string.` };
       if (e.delete !== undefined && typeof e.delete !== "boolean")
         return { ok: false, reason: `Entry ${i + 1}: "delete" must be true or false.` };
     }
     return { ok: true, data: raw as MainOptionalTypes[] };
   }
   ```
2. In `ConfigManager`: make `get()` return validated data only, expose `getError(): string | null`, and in `initPersistentState` restore the path only when validation passes. `set()` must refuse to write while the loaded file is invalid.
3. In `ConfigFile.tsx` / `ConfigComponent.tsx`: when the selected file is invalid, show the reason in red under "Active Configuration" and hide "Next Step (Execute)".
4. `readJsonSync` currently returns `null` both for "file missing" and "invalid JSON". Change the IPC handler in `main.ts:158-171` to return `{ exists, data, error }` so a file with a syntax error is reported instead of being treated as an empty config and then overwritten on the first edit.
5. Add a small React error boundary around `<Wizard />` in `NewComponent.tsx` that shows the error and a "Forget config file" button (calls `setPath(null)` and clears `last-config-path.json`). `setPath(null)` currently does not clear the persisted path (`ConfigManager.ts:59`), fix that at the same time.

**Verify.** Select `electron/package.json` as config: an error is shown, the file is not modified, restart opens on step 1 without a crash. Select a file containing `[null]`: same.

---

<a id="sc-03"></a>
### SC-03 - Row results stick to the wrong rows after editing

**Severity:** High | **Where:** `electron/src/renderer/components/Wizard.tsx:26, 63-71, 120-124`, `electron/src/renderer/components/LogicComponent.tsx:26-56, 98`

**Problem.** `rowStates` is `Record<number, RowState>` keyed by array index and is only cleared by the Reset button. After a run finishes the list is editable again. "Add New Entry" prepends at index 0, so every result shifts down by one: the new empty row shows "FINISHED" with someone else's log, and a red "ERROR OCCURRED" frame moves to a healthy entry. Remove and reorder do the same. `key={index}` in `LogicComponent.tsx:98` also makes per-card UI state (expanded logs, log height, open delete modal) follow the position instead of the entry.

**Fix (small).** Clear results whenever the entry list changes after a run. In `Wizard.tsx` pass a callback `onConfigMutated={() => { setRowStates({}); setIsFinished(false); }}` to `LogicComponent`, and call it at the top of `handleAddItem`, `handleRemoveItem`, `handleMoveItem` and `handleUpdateItem`. This matches `PLAN.md` ("once user starts interacting with anything, reset all states").

**Fix (better, optional).** Give each entry a stable runtime id (a `WeakMap<object, string>` does not survive the JSON round trip, so keep a parallel `ids: string[]` array in `LogicComponent` that is updated by the same add/remove/move operations) and use it as `key` and as the `rowStates` key.

**Verify.** Run a batch, then press "Add New Entry": all rows return to "WAITING IN QUEUE", no log is shown on the new row.

---

<a id="sc-04"></a>
### SC-04 - No pre-flight validation before Start

**Severity:** High | **Where:** `electron/src/renderer/components/Wizard.tsx:29-40, 53-59`, `electron/src/renderer/components/LogicComponent.tsx:191-203`, `electron/src/main/main.ts:247-271`

**Problem.** `startSync` calls `validateDirectories()` but ignores the result. Start is enabled as soon as there is at least one entry, so the batch runs with:

- empty source/target (fails later with "Source path has to be absolute: "),
- folders that do not exist (the red cross is shown, but nothing stops the run),
- source equal to target, or one inside the other (detected only **after** rclone fails with exit code 7, `main.ts:247`),
- two entries writing to the same target where one has delete enabled (the later sync deletes what the earlier copy just wrote; `structure.json` test data does exactly this on purpose, but for a layman it is almost always a mistake).

For a backup tool aimed at non-technical users, a run that half-fails is worse than a run that refuses to start with a clear reason.

**Fix.**

1. Add an IPC handler `sync:preflight` in `main.ts` that takes the entries and returns `Array<{ index: number; problems: string[]; warnings: string[] }>`. Move the overlap logic from `main.ts:248-255` into a pure function `detectOverlap(source, target): "same" | "source-in-target" | "target-in-source" | null` (use `fs.realpathSync` on existing paths first so symlinks and `/Volumes/X/../X` are compared correctly) and reuse it in both places.
   - problems: empty source/target, source missing, target missing, not a directory, overlap.
   - warnings: same target used by more than one entry when any of them has `delete: true`; source directory is empty while `delete: true` (classic "drive not mounted" wipe).
2. Expose it in `preload.ts` and both typings (see SC-15 about the duplicated typing).
3. In `Wizard.tsx` run preflight inside the existing `validateDirectories` effect and keep the result in state. Disable Start while any entry has problems; show the problem text in the card (next to the existence icon). Warnings go into the confirmation of SC-05.
4. Keep the main-side checks at run time too (state can change between preflight and start).

**Verify.** Entry with empty target: Start is disabled and the card says why. Source `/a/b`, target `/a`: blocked before rclone starts.

---

<a id="sc-05"></a>
### SC-05 - No confirmation before a destructive (delete) run

**Severity:** High | **Where:** `electron/src/renderer/components/Wizard.tsx:53`, `electron/src/renderer/components/RowCRUDComponent.tsx:404-462`, existing `ConfirmationModal.tsx`

**Problem.** "Enable Destructive Delete" turns the entry into `rclone sync`, which deletes everything in the target that is not in the source. The only explanation is a hover popover, and Start launches all entries immediately. `PLAN.md` asked for "proper warnings if sync mode will be selected"; removing a config row needs a confirmation today, deleting real files does not.

**Fix.** In `Wizard.tsx`, when Start is clicked and at least one entry has `delete: true` (or preflight from SC-04 returned warnings), open the existing `ConfirmationModal` (`type="delete"`) instead of starting:

- title: "Start sync with delete enabled?"
- message: "Files in the destination that do not exist in the source will be permanently deleted for these entries:"
- items: one line per destructive entry, `source -> target`, plus any preflight warnings
- confirmLabel: "Start", cancelLabel: "Cancel"

Start the batch only from `onConfirm`. Also make the label on the button reflect the content: "Start Copy" when no entry deletes, "Start Sync" otherwise.

**Verify.** One entry with delete ticked: Start opens the modal listing that entry; Cancel leaves everything idle.

---

<a id="sc-06"></a>
### SC-06 - rclone cannot be stopped and survives closing the app

**Severity:** High | **Where:** `electron/src/tools/driveCompression.ts:83` (frozen dir), `electron/src/main/main.ts:69-71, 184-286`, `electron/src/renderer/tools/driveCompressionMultiple.ts`

**Problem.**

- There is no Stop/Cancel. A wrong target or a multi-hour job can only be ended by quitting.
- Quitting does not end it either: `window-all-closed` calls `app.quit()`, but the spawned rclone is an independent child and keeps running with no UI. With delete enabled that is a deletion job the user believes was cancelled.
- If only the window is destroyed while a job runs, the `event.sender.send(...)` calls in `main.ts:212-228` throw "Object has been destroyed" inside the rclone callbacks.
- The renderer loop would also continue with the next entries after one is killed.

**Fix.** Needs one small, backwards-compatible change in the frozen dir.

1. `electron/src/tools/commonTypes.ts`: add `signal?: AbortSignal` to `DriveCompressionOptions`.
2. `electron/src/tools/driveCompression.ts:83`: `const child = spawn(mainExec, args, { signal: options.signal });`. Node kills the child on abort and emits `error` (AbortError), which the existing handler at line 117 already turns into `end(err.message, duration)`. Guard against `end` being called twice (both `error` and `close` fire) with a local `let ended = false`.
3. `main.ts`: keep `let currentAbort: AbortController | null`; create it in `sync:start`, pass `signal`, clear it in a `finally`. Add `ipcMain.on("sync:stop", () => currentAbort?.abort())`. Reject a second `sync:start` while one is running.
4. `main.ts`: wrap sends in a helper `const send = (ch, payload) => { if (!event.sender.isDestroyed()) event.sender.send(ch, payload); }`.
5. `main.ts`: `app.on("before-quit", () => currentAbort?.abort())`. Also handle the window `close` event: if a job is running, show `dialog.showMessageBoxSync` ("A sync is running. Stop it and quit?") and `preventDefault()` on "Keep running".
6. Renderer: add `stopSync` to preload, a "Stop" button in `LogicComponent` (shown while `isSyncing`), and an `aborted` flag in `renderer/tools/driveCompressionMultiple.ts` so the loop breaks instead of starting the next entry. Rows that never started should end as "SKIPPED", not stay "WAITING".
7. Translate the abort error to "Stopped by user" in the row.

**Verify.** Start a large copy, press Stop: the row ends as "Stopped by user", `pgrep rclone` prints nothing, later rows are not started. Start again and quit with Cmd+Q: prompt appears, and after confirming `pgrep rclone` prints nothing.

---

<a id="sc-07"></a>
### SC-07 - Progress bar and logs freeze during large files

**Severity:** High | **Where (frozen dir):** `electron/src/tools/generateRcloneParams.ts:41, 86`, `electron/src/tools/driveCompression.ts:26, 96-112`, `electron/src/tools/LogBufferer.ts:29, 46-48`

**Problem.** Reproduced with the bundled rclone 1.73.0, one 40 MiB file throttled to 8 MiB/s. Raw stdout chunks with the current flags (`-v -P --stats=1s --stats-one-line`):

```
1070 OUT "8.027 MiB / 40 MiB, 20%, 0 B/s, ETA -"
2070 OUT "16.027 MiB / 40 MiB, 40%, 8.027 MiB/s, ETA 2s"
3070 OUT "24.027 MiB / 40 MiB, 60%, 8.014 MiB/s, ETA 1s"
4075 OUT "32.027 MiB / 40 MiB, 80%, 8.007 MiB/s, ETA 0s"
5070 OUT "\n2026/12/09 17:45:47 INFO  : big.bin: Copied (new)\n40 MiB / 40 MiB, 100%, ..."
```

With `-P` and no terminal, rclone writes each stats update **without a trailing newline**; a newline only arrives when a file completes. Three things then go wrong:

1. `handleData` splits on newlines and keeps the unterminated tail in `stdoutRemainder`, so during one big file nothing is emitted: no progress, no log. A 50 GB video shows "SYNCING: 0%" for its whole duration and the app looks hung.
2. When the newline finally arrives the "line" is several stats glued together (`...20%, 0 B/s, ETA -16.027 MiB / 40 MiB, 40%...`). The regex is anchored with `^` and takes the **first** percentage, which is the oldest value.
3. `LogBufferer.flush` calls the progress callback only when at least 3 lines were buffered in the 100 ms window, and only for the last 3. Flushes with 1-2 lines are never parsed. `collect()` also returns early when no `log` callback is given, so progress depends on logging being enabled.

Net effect: progress works only by accident when many small files produce a steady stream of log lines.

**Fix.** Same capture without `-P`:

```
1032 ERR "2026/12/09 17:45:57 INFO  :     8.027 MiB / 40 MiB, 20%, 0 B/s, ETA -\n"
2032 ERR "2026/12/09 17:45:58 INFO  :    16.027 MiB / 40 MiB, 40%, 8.027 MiB/s, ETA 2s\n"
```

One complete line per second, on stderr.

1. `generateRcloneParams.ts`: remove `"-P"` from the flags tuple type (line 41) and the value (line 86). Update the four expectations in `generateRcloneParams.test.ts` (lines 39, 56, 69, 87).
2. `driveCompression.ts:26`: un-anchor the regex so it matches the stats inside a log line:
   ```ts
   const match = line.match(/ \/ [^,]+, (\d+)%,/);
   ```
   (`0 B / 0 B, -, ...` has no percentage and correctly does not match.)
3. Parse every line, not "last 3 if at least 3": in `LogBufferer.flush` call `lastLinesCallback(this.buffer)` whenever the buffer is non-empty, and in `collect()` move the `if (!this.log) return;` so lines are still buffered for the callback. Simpler alternative: call `processOneLog(line)` directly in `handleData` and drop `setLastLinesCallback`.
4. Optional: do not forward the once-per-second stats lines to the log (they are already shown as the progress bar), otherwise a one-hour job adds 3600 lines (see SC-08).
5. Known limitation to leave as is: the percentage can drop while rclone is still discovering files. `--check-first` would avoid that but delays the start on big trees, so I do not recommend it by default; mention the behaviour in the UI help text instead.
6. Update the root helper `stream.ts:4` (same regex) or delete it (SC-14).
7. Add a unit test for the parser with the real lines above (extract `parseProgressPercent(line): number | null`).

**Verify.** Repeat the capture: copy one large file to another volume (same-volume APFS copies are instant clones and prove nothing) with `BWLIMIT=8M`; the bar must move every second.

---

<a id="sc-08"></a>
### SC-08 - Logs grow without limit and slow the UI

**Severity:** Medium | **Where:** `electron/src/renderer/components/Wizard.tsx:86-95`, `electron/src/renderer/components/RowCRUDComponent.tsx:40-44, 593, 627-628`, `electron/src/main/main.ts:187, 216, 274-276`

**Problem.**

- Every log chunk does `logs: [...prev.logs, line]` (full copy) and re-renders `logs.join("\n")` into one `<pre>`. With `-v` rclone logs each file, so a 100k-file backup makes the UI progressively slower (quadratic copying, one huge text node, forced scroll on every update).
- Logs are auto-expanded for every running row, so the cost is always paid.
- `LogBufferer` joins up to 100 ms of output into one string, so the "(N)" counter in "Show Logs (N)" counts chunks, not lines.
- `main.ts:187` `accumulatedLogs` keeps every chunk for the whole job only to show the last 10 on error.

**Fix.**

1. In `Wizard.tsx` `log:` split the chunk into lines and cap: `const next = [...prevLogs, ...line.split("\n")]; logs: next.length > MAX ? next.slice(-MAX) : next` with `MAX = 2000`. Show "showing last 2000 lines" above the `<pre>` when truncated.
2. `main.ts`: keep a ring of the last 10-20 lines (`push` then `shift` when longer), not the full history.
3. Optional: a "Save full log..." action that writes the complete rclone output to a file chosen by the user; write it from main as a stream (`fs.createWriteStream`) so nothing is held in memory.
4. Optional: do not auto-expand logs on `running`, only on `error`.

**Verify.** Sync a tree with tens of thousands of small files: memory of the renderer stays flat and scrolling stays responsive.

---

<a id="sc-09"></a>
### SC-09 - Errors are shown in developer language, no batch summary

**Severity:** Medium | **Where:** `electron/src/main/main.ts:234-285`, `electron/src/renderer/components/RowCRUDComponent.tsx:151-157, 632-634`, `electron/src/renderer/components/Wizard.tsx:114-117, 149-156`

**Problem.**

- Validation errors reach the user verbatim, e.g. `generateRcloneParams.ts error: ENOENT: no such file or directory, stat '/Volumes/Backup/x'`.
- Only rclone exit code 7 is translated. Other documented codes (1 syntax/usage, 2 uncategorised, 3 directory not found, 4 file not found, 5 temporary error - retry may help, 6 less serious errors such as some files not transferred, 8 transfer limit) show as "Process exited with code N".
- The card shows "ERROR OCCURRED"; the reason is only inside the log panel.
- After the batch, step 2 gets a tick (`isFinished`) regardless of failures and there is no "3 of 5 succeeded" summary. The user must scroll through all cards.

**Fix.**

1. Add `electron/src/main/humanizeError.ts` with a pure `humanizeError(raw: string, ctx: { source: string; target: string }): string`:
   - `/ENOENT.*stat '(.+)'/` -> "Folder not found: <path>. Is the drive connected?"
   - `/has to be absolute/` -> "Source or destination is not set."
   - `/exists but is not a directory/` -> "<path> is a file, not a folder."
   - exit code table above -> one sentence each; keep the existing code 7 overlap text.
   - always append the raw message on a new line ("Details: ...") so nothing is hidden.
   Use it in the `catch` of `sync:start`.
2. In `RowCRUDComponent` show the first line of `state.error` under the progress bar in red when status is `error`.
3. In `Wizard.tsx` compute a summary after `driveCompressionMultiple` resolves and show it above the list ("Finished: 4 succeeded, 1 failed" with green/red styling). Show the tick on step 2 only when all rows are `done`; use a warning mark otherwise.

**Verify.** Entry pointing at an unplugged drive: the card reads "Folder not found ... Is the drive connected?" and the summary reports one failure.

---

<a id="sc-10"></a>
### SC-10 - Config write failures are silent, new config is not created

**Severity:** Medium | **Where:** `electron/src/renderer/tools/ConfigManager.ts:21-27, 88-97`, `electron/src/renderer/components/LogicComponent.tsx:26-56`, `electron/src/renderer/components/ConfigFile.tsx:18-31`, `electron/src/main/main.ts:173-181`

**Problem.**

- `setConfig` returns `false` when `writeJsonSync` fails (read-only location, removed drive, permission). No caller checks it, and `notify()` is skipped, so the UI simply ignores the click with no message.
- "Create New Configuration" only stores the chosen path; no file is written until the first entry is added. `initPersistentState` restores the last path only when the file can be read, so a freshly created, still empty config is forgotten after restart.
- If the user picks an existing file in the save dialog and confirms the OS "Replace?" prompt, the file is not replaced; its old content is loaded.
- `fs.writeFileSync` straight onto the config is not atomic; a crash mid-write leaves a truncated file, which then hits SC-02.

**Fix.**

1. `main.ts` `file:write-json-sync`: write to `filePath + ".tmp"` then `fs.renameSync` over the target; return `{ ok: boolean, error?: string }`.
2. `ConfigManager.set`: surface the error (`lastError` + `notify()`); `LogicComponent` shows a red banner "Could not save config: <reason>".
3. `ConfigFile.handleCreateNew`: after the dialog returns, write `[]` to the path immediately (this also makes "Replace" behave as the OS dialog promised), then `onChange(path)`.

**Verify.** `chmod a-w` the config, press "Add New Entry": banner appears. Create a new config, restart without adding entries: the app reopens that config.

---

<a id="sc-11"></a>
### SC-11 - Windows paths skip validation

**Severity:** Medium | **Where (frozen dir):** `electron/src/tools/generateRcloneParams.ts:46-50`

**Problem.** `processPath` returns early for anything containing `:` ("assume it's a remote"). Every Windows path (`C:\Users\...`) contains a colon, so on Windows none of the checks run: not absolute, does not exist, is a file. The run still works for valid paths because rclone understands drive letters, but invalid ones fail later with a raw rclone message, and the behaviour differs from macOS. The UI offers no way to enter a remote at all (paths come from the OS folder picker or drag & drop), so the remote branch is only reachable by hand-editing the JSON.

**Fix.**

```ts
const isWindowsDrivePath = (p: string) => /^[a-zA-Z]:[\\/]/.test(p) || p.startsWith("\\\\");
if (p.includes(":") && !isWindowsDrivePath(p)) return p; // rclone remote
```

Add tests for `C:\\dir`, `c:/dir`, `\\\\server\\share\\dir` and `remote:bucket/path`. Because `path.isAbsolute` is platform dependent, call `path.win32.isAbsolute` for the drive-letter case so the test passes on the Linux CI runner; skip the `fs.statSync` part of those tests when `process.platform !== "win32"`.

Decide separately whether remotes should be supported in this app at all. If not, the simplest rule is "local absolute paths only" and the remote branch can go.

**Verify.** New unit tests pass on CI; on Windows a non-existing `C:\nope` gives the same "folder not found" error as on macOS.

---

<a id="sc-12"></a>
### SC-12 - Unused remote script loaded from a CDN

**Severity:** Medium | **Where:** `electron/index.html:8-12`, `electron/public/ace-web-component.js` (867 lines)

**Problem.** `index.html` loads `/ace-web-component.js` with `data-main-ace="https://cdnjs.cloudflare.com/ajax/libs/ace/1.43.3/ace.min.js"`. No `<ace-editor>` element or import exists anywhere in `electron/src`. It is shipped in every build, and if the loader ever fetches the URL the app executes third-party code inside a window that has file read/write IPC (see SC-13). It also ties a local-only tool to the network.

**Fix.** Delete the `<script>` block from `electron/index.html` and delete `electron/public/ace-web-component.js`. If a JSON editor for the config is planned, bundle Ace through npm instead of a CDN.

**Verify.** `npm run build` passes, app starts with the network disabled, DevTools Network tab shows no external requests.

---

<a id="sc-13"></a>
### SC-13 - Electron security hardening

**Severity:** Medium | **Where:** `electron/src/main/main.ts:14-16, 34, 136, 148-150, 158-181`, `electron/index.html`

**Problem.** Individually small, together they remove most of Electron's safety net:

| Line | Setting | Risk |
|------|---------|------|
| `main.ts:14-16` | `no-sandbox`, `disable-gpu-sandbox`, `disable-setuid-sandbox` | Renderer runs unsandboxed. The comment says it prevents crashes on macOS; that was for the previous app's ffmpeg setup and is probably obsolete. |
| `main.ts:34` | `webSecurity: false` | Disables same-origin policy. Nothing in the app needs it (all content is local). |
| `main.ts:158-181` | `file:read-json-sync`, `file:write-json-sync` | Renderer can read any JSON and **write any path** on disk with the user's rights. |
| `main.ts:148-150` | `shell.openExternal(url)` | Any scheme is opened (`file:`, custom protocol handlers). |
| `main.ts:136` | ``execAsync(`"${rclonePath}" version`)`` | Shell string; breaks or injects when the install path contains quotes or `$`. |
| `index.html` | no Content-Security-Policy | Nothing limits script sources. |

There is no remote content today (after SC-12), so exploitation needs another bug first. But the fixes are cheap.

**Fix.**

1. Remove the three `appendSwitch` lines and `webSecurity: false`; add `sandbox: true` to `webPreferences`. Test on both macOS architectures and Windows. If a crash returns, re-add only the specific switch with a comment naming the crash.
2. Narrow the file IPC. The renderer needs exactly two files: the config and `last-config-path.json`.
   - Keep the last-path file entirely in main: `config:getLastPath` / `config:setLastPath` (this also removes the path-separator guess in `ConfigManager.ts:18`).
   - Main keeps a `Set<string>` of paths the user approved through `dialog:openFile`, `dialog:saveFile`, a drop (`getPathForFile` result passed through a new `config:approvePath`), or the restored last path. `config:read` / `config:write` reject anything else and anything not ending in `.json`.
3. `openExternal`: `const u = new URL(url); if (u.protocol !== "https:") return;` and optionally an allow-list of `github.com` and `rclone.org`.
4. `execFile(rclonePath, ["version"])` (promisified) instead of `exec`.
5. Add to `index.html` head:
   ```html
   <meta http-equiv="Content-Security-Policy"
         content="default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:" />
   ```
   In dev, Vite needs `connect-src ws://localhost:5173` and inline scripts for React refresh; inject the strict policy only in the production build (Vite `transformIndexHtml` plugin) or set it from main with `session.defaultSession.webRequest.onHeadersReceived` when `!isDev`.
6. Block navigation and new windows: `mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }))` and `will-navigate` -> `preventDefault()` unless the URL is the app's own.

**Verify.** App works packaged on macOS and Windows. In DevTools, `window.electronAPI.writeJsonSync("/tmp/x.json", {})` (or its replacement) is rejected.

---

<a id="sc-14"></a>
### SC-14 - Dead code and leftovers from WebMCompressor / single mode

**Severity:** Low | **Where:** see list

**Problem.** The app renders `App -> NewComponent -> Wizard -> ConfigComponent / LogicComponent -> RowCRUDComponent`, plus `Footer`, `ConfigFile`, `DropzoneFile`, `DropzoneDirectory`, `ConfirmationModal`. Everything below is not reachable from `App.tsx` but is still compiled, linted (it accounts for a good part of the 49 errors) and shipped.

Not referenced by the running app:

- Single-pair UI: `PreviousComponent.tsx`, `DirectorySelector.{tsx,css}`, `DirectoryDisplay.{tsx,css}`, `DeleteModeToggle.{tsx,css}`, `SyncProgress.{tsx,css}`, `LogViewer.{tsx,css}`, `StatusModal.{tsx,css}`
- WebMCompressor: `FileList.{tsx,css}`, `EditModal.{tsx,css}`, `GlobalSettings.tsx`, `SettingsForm.{tsx,css}`, `CommandModal.{tsx,css}`, `RejectionModal.{tsx,css}`, `renderer/types/index.ts`, `renderer/columnWidths.ts`
- Main: `main/bins.ts` (`getRclonePath` is never imported), `main/types.d.ts` (ffmpeg/ffprobe module declarations)
- Packaging: `electron/setup.json` (ffmpeg settings; listed in `build.files` in `electron/package.json` and in the artifact paths of `pipeline.yml` and `release.yml`), dependencies `@ffmpeg/ffmpeg` and `@ffmpeg/util`
- Repo: `electron/Gemini_Generated_Image_uz0gi6uz0gi6uz0g.png` (518 KB, unreferenced), root `stream.ts` (scratch script, has type errors), root `yarn.lock` next to `package-lock.json`
- `.gitignore` ignores `/public/` while `public/download.html` is tracked (probably generated by `.github/generate_download_helper`; either untrack it or drop the ignore rule)
- Comments still naming WebMCompressor/ffprobe: `electron/test-closest-to-ci-cd.sh:42-46`, `PLAN.md:1`

**Decision needed.** `PLAN_MULTIPLE.md` says "don't touch PreviousComponent.tsx and anything which is child of this". If the single-pair UI is kept as a reference on the `main` branch, it can be removed here; if you want both modes in one app, wire it in as a tab instead of leaving it dormant.

**Fix.** Delete in small commits, after each one run `cd electron && npx tsc -b && npm run build`:

1. WebMCompressor leftovers (no decision needed).
2. `bins.ts`, `types.d.ts`, `setup.json` + its three references, ffmpeg dependencies (`npm uninstall @ffmpeg/ffmpeg @ffmpeg/util`).
3. Stray repo files.
4. Single-pair UI (after the decision above).

Also rename `NewComponent` (it is only a wrapper `div`) or inline it into `App.tsx`, and fix the `configWizzardStep` typo.

**Verify.** Build and package still work; `npx eslint .` error count drops.

---

<a id="sc-15"></a>
### SC-15 - Lint is red and not part of CI

**Severity:** Low | **Where:** `electron/eslint.config.js`, `.github/workflows/pipeline.yml` (job `test-and-build`), many files

**Problem.** `npx eslint .` reports 49 errors and 2 warnings; the pipeline runs unit tests and the build but not lint, so the number only grows. Main groups:

- `no-explicit-any` (most of them), including `window.electronAPI as any` in `Wizard.tsx:31`
- `react-hooks/set-state-in-effect` in `RowCRUDComponent.tsx:141-147`
- `ban-ts-comment` at `RowCRUDComponent.tsx:420` (`anchorName` is set but never used by any CSS; remove the property and the comment)
- unused imports/variables, several inside the frozen tools dir (`driveCompression.ts:8`, `driveCompressionMultiple.ts:1`, tests)
- `electron/eslint.config.js` ignores only `dist`; add `dist-electron`, `release`, `coverage`, `public`
- `globals.browser` is applied to main/preload/tools; add a second block with `globals.node` for `src/main`, `src/preload`, `src/tools`

Related type-safety gap: the `window.electronAPI` interface is declared twice (`preload.ts:63-83` and `renderer/vite-env.d.ts:3-23`) and must be edited in both places. That is why `Wizard.tsx` casts to `any`.

**Fix.**

1. Do SC-14 first (removes a share of the errors for free).
2. Create `electron/src/shared/electronApi.d.ts` (or `.ts` exporting `type ElectronAPI`) and reference it from both `preload.ts` and `vite-env.d.ts`; type the progress payload as `ProgressData` instead of `any`.
3. Fix the remaining renderer/main errors. For the auto-expand effect derive the default from status and keep only the user's override in state:
   ```ts
   const [userToggle, setUserToggle] = useState<boolean | null>(null);
   const autoExpanded = state?.status === "running" || state?.status === "done" || state?.status === "error";
   const isLogsExpanded = userToggle ?? autoExpanded;
   ```
4. Tools dir: either fix the unused imports (needs unfreeze) or add an override that downgrades those rules to warnings for `src/tools/**`.
5. Add to `pipeline.yml` after "Run Tests": `cd electron && npm run lint`.
6. Optional: add `"typecheck": "node scripts/generate-version.js && tsc -b"` and run it in CI before the build for a faster failure.

**Verify.** `npm run lint` exits 0 locally and in CI.

---

<a id="sc-16"></a>
### SC-16 - No tests for renderer/main logic

**Severity:** Low | **Where:** `electron/src/renderer/tools`, `electron/src/main`

**Problem.** The four test files cover only `electron/src/tools`. The bugs in SC-01, SC-02, SC-03 and SC-04 all sit in untested glue code. `ts.sh --test` already runs any `*.test.ts` with node's runner, so adding tests costs nothing in tooling as long as the logic is in pure functions without `window`/`electron` imports.

**Fix.** While fixing the items above, extract and test:

- `validateConfig(raw)` (SC-02): null, object, `[null]`, wrong types, valid.
- `moveItem(list, from, to)` (SC-01): NaN, out of range, same index, normal move.
- `detectOverlap(source, target)` (SC-04): same, nested both ways, siblings with a common prefix (`/a/b` vs `/a/bc` must not be an overlap).
- `humanizeError(raw, ctx)` (SC-09).
- `parseProgressPercent(line)` (SC-07) with the real rclone lines.

Place them next to the code (`*.test.ts`); check that `tsconfig.app.json` / `tsconfig.main.json` exclude `**/*.test.ts` so they are not bundled.

**Verify.** `/bin/bash ts.sh --test` shows the new suites; coverage threshold in `node.config.json` (60% lines) still passes.

---

<a id="sc-17"></a>
### SC-17 - Dry-run preview (feature)

**Severity:** Low (suggestion) | **Where:** `electron/src/tools/generateRcloneParams.ts:97-100` (already supports it), `electron/src/main/main.ts`, `LogicComponent.tsx`

**Idea.** The tools add `--dry-run` when `process.env.DRY_RUN` is set. A "Preview (dry run)" button next to Start would let a user see what a delete-enabled entry would remove before doing it. That is the single most useful safety feature for this audience and pairs with SC-05.

**How.** Add `dryRun: boolean` to the `sync:start` payload. In main, set `process.env.DRY_RUN = "1"` before calling `driveCompression` and delete it in `finally` (works without touching the frozen dir because jobs run strictly one at a time; with unfreeze, pass it as a proper option instead). Mark the row as "PREVIEW FINISHED - nothing was changed" and keep the log expanded. Clear preview results before a real run.

**Verify.** Preview on a delete-enabled entry lists "Skipped delete as --dry-run is set" lines and the target folder is unchanged.

---

<a id="sc-18"></a>
### SC-18 - Docs and packaging metadata out of date

**Severity:** Low | **Where:** `README.md`, `PLAN.md`, `electron/package.json`, `RowCRUDComponent.tsx:334, 397`, `main.ts:82-84`

**Problem.**

- `README.md` describes the single source/destination app. The bulk workflow (config file, entries, order of execution, what delete does) and the JSON format are not documented; `electron/src/renderer/example.json` exists but is not linked.
- `electron/package.json`: `mac.category` is `public.app-category.video` (should be `public.app-category.utilities`); `hardenedRuntime: true` has no effect without signing; the `portable` Windows target is still built although the last commits say "no portable" (confirm which is intended, `.github/generate_download_helper/config.ts` still lists it).
- "Reveal in Finder" is shown on Windows too. `shell.showItemInFolder(dir)` opens the parent with the folder selected; for a directory `shell.openPath(dir)` (opens the folder itself) is usually what the user expects.
- `PLAN.md` is titled "WebM Compressor - Development Plan" and mentions "ffmpeg embedded in the app".
- The done-file name used by the workflow is `SUGGESTED_CHAGES_DOME.md`; keep or correct it deliberately.

**Fix.** Add a "Bulk mode" section to the README with a screenshot, the config format and the meaning of `delete`; fix the category; decide on portable; expose `process.platform` through preload and label the button "Reveal in Finder" / "Show in Explorer".

---

<a id="sc-19"></a>
### SC-19 - Small robustness items

**Severity:** Low | **Where:** see each

1. **Final progress condition is inverted** - `main.ts:221`: the "pending" progress is sent only if 300 ms have passed since the last send, which is the case where nothing is pending. Track `lastProgressSentData` and send when `lastProgressData !== lastProgressSentData`. Cosmetic today because a finished row is drawn at 100%.
2. **Timers not cleared** - `DropzoneDirectory.tsx:54` and `DropzoneFile.tsx:54` start a 3 s `setTimeout` that is never cleared on unmount or on a second error. Keep the id in a ref and clear it.
3. **Dropzone duplication** - `DropzoneDirectory.tsx` and `DropzoneFile.tsx` are 95% identical; every instance also adds three `window` listeners. Extract a shared `useGlobalDragging()` hook (one listener set, shared state).
4. **No single-instance lock** - two app instances can run two batches over the same folders. Add `app.requestSingleInstanceLock()` and focus the existing window on `second-instance`.
5. **`file:exists` naming** - `main.ts:122` returns true only for directories; rename the channel and API to `directoryExists`.
6. **Sequential existence checks** - `Wizard.tsx:32-38` awaits two IPC calls per entry in a loop on every config change; use `Promise.all`, and ignore stale results (compare a request counter) so a slow answer cannot overwrite a newer one.
7. **Tools CLI entry (frozen dir)** - `tools/driveCompressionMultiple.ts:26` logs `process.argv` on import, line 39-44 swallows JSON parse errors and continues with an empty list, line 69 prefixes errors with the wrong file name. The file is compiled into the app by `tsconfig.main.json` although only the renderer copy is used.
8. **`accentColor`/inline styles** - `RowCRUDComponent.tsx` is 700 lines, mostly inline style objects recreated on every render. Moving them to `RowCRUDComponent.css` (the project convention per `PLAN.md`: raw CSS files) would halve the file. Do this last; it is pure refactoring.
