# Suggested changes - done / put aside

Items moved here from [SUGGESTED_CHANGES.md](SUGGESTED_CHANGES.md) once they are solved or put aside. IDs are the same as in that file and are never renumbered.

Status: **solved** = implemented, **put aside** = deliberately not done (reason is given in the section).

## Open questions (need your decision)

Collected from the sections below, nothing else is open.

| From | Question |
|------|----------|
| SC-08 | Keep the complete log of a run in a file ("Open full log")? Today only the last 2000 lines of each entry exist. |
| SC-11 | Should rclone remotes (`name:path`) be supported at all? The UI can't enter one, the code path is still there. |
| SC-13 | The sandbox is on. Not run on macOS x64, Windows, the packaged app and dev mode: try them. |
| SC-18 | Portable Windows build: keep or remove? It is still built and on the download page. |

| ID | Title | Status | Date | Severity | Short description |
|----|-------|--------|------|----------|-------------------|
| [SC-01](#sc-01) | Folder dropped next to a dropzone corrupts the config | solved | 2026-12-09 | Critical | Dropping a folder on a card outside the dropzone deleted the first entry, wrote `null` into the config and crashed the UI on every start. |
| [SC-02](#sc-02) | Config file content is never validated | solved | 2026-12-09 | Critical | Any `.json` that was not an array of entries crashed the app permanently and a foreign JSON file could be overwritten. |
| [SC-03](#sc-03) | Row results stick to the wrong rows after editing | solved | 2026-12-10 | High | Results of a run were keyed by position; add, remove or reorder after a run showed them on the wrong entry. |
| [SC-04](#sc-04) | No pre-flight validation before Start | solved | 2026-12-10 | High | Start was enabled with empty rows, missing folders, identical or overlapping source/target. |
| [SC-05](#sc-05) | No confirmation before a destructive (delete) run | solved | 2026-12-10 | High | `rclone sync` jobs started with one click; the only warning was a hover popover. |
| [SC-06](#sc-06) | rclone cannot be stopped and survives closing the app | solved | 2026-12-10 | High | No Stop button; closing the window left rclone running in the background and main could throw on a destroyed window. |
| [SC-07](#sc-07) | Progress bar and logs freeze during large files | solved | 2026-12-10 | High | With `-P` rclone printed stats without newlines, so nothing reached the UI until a file finished. |
| [SC-08](#sc-08) | Logs grow without limit and slow the UI | solved | 2026-12-10 | Medium | Whole log array was copied on every chunk and rendered as one string; main kept all logs too. |
| [SC-09](#sc-09) | Errors are shown in developer language, no batch summary | solved | 2026-12-10 | Medium | Messages like `generateRcloneParams.ts error: ENOENT...`; "Execute" showed a tick even when rows failed. |
| [SC-10](#sc-10) | Config write failures are silent, new config is not created | solved | 2026-12-10 | Medium | A failed write looked like a UI that ignores clicks; "Create New" did not create the file. |
| [SC-11](#sc-11) | Windows paths skip validation | solved | 2026-12-10 | Medium | `C:\...` contains a colon and was treated as an rclone remote, so no checks ran on Windows. |
| [SC-12](#sc-12) | Unused remote script loaded from a CDN | solved | 2026-12-10 | Medium | `index.html` loaded the Ace editor loader pointing at cdnjs; nothing used it. |
| [SC-13](#sc-13) | Electron security hardening | solved | 2026-12-10 | Medium | `webSecurity: false`, sandbox disabled, IPC that read/wrote any path, unchecked `openExternal`, `exec` with a string, no CSP. |
| [SC-14](#sc-14) | Dead code and leftovers from WebMCompressor / single mode | solved | 2026-12-10 | Low | About 15 unused components, ffmpeg dependencies and types, `setup.json`, a 518 KB image, stray root files. |
| [SC-15](#sc-15) | Lint is red and not part of CI | solved | 2026-12-10 | Low | 49 ESLint errors; pipeline ran tests and build only; duplicated `window.electronAPI` typings. |
| [SC-16](#sc-16) | No tests for renderer/main logic | solved | 2026-12-10 | Low | Only the frozen tools were tested. |
| [SC-17](#sc-17) | Dry-run preview (feature) | solved | 2026-12-10 | Low | "Preview" action which runs everything with `--dry-run`. |
| [SC-18](#sc-18) | Docs and packaging metadata out of date | solved | 2026-12-10 | Low | README described single-pair mode, config format undocumented, mac category "video", "Reveal in Finder" on Windows. |
| [SC-19](#sc-19) | Small robustness items | solved | 2026-12-10 | Low | Final progress condition inverted, timers not cleared, no single-instance lock, noisy CLI entry in tools. |

---

<a id="sc-01"></a>
### SC-01 - Folder dropped next to a dropzone corrupts the config

**Status:** solved (2026-12-09) | **Severity:** Critical (data loss + permanent crash) | **Where:** `electron/src/renderer/components/RowCRUDComponent.tsx:82-101`, `electron/src/renderer/components/LogicComponent.tsx:49-56`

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

**What was done.**

- `electron/src/renderer/components/RowCRUDComponent.tsx`: row reordering uses a dedicated drag type `application/x-laymansync-row`. `handleDragOver` and `handleDrop` return without `preventDefault()` for any other drag, and `handleDrop` ignores a non-integer or unchanged index.
- New pure helper `electron/src/renderer/tools/moveItem.ts` (returns `null` for NaN / out-of-range / same index). `handleMoveItem` in `LogicComponent.tsx` uses it and does not write the config when it returns `null`.
- Optional step 3 done in `NewComponent.tsx`: window-level `dragover` / `drop` listeners, so a file dropped outside every dropzone does nothing instead of navigating the window away. Drags already claimed by a dropzone or a row are left alone.

**Verification.**

- Run: `electron/src/renderer/tools/moveItem.test.ts` (4 tests, includes the NaN case), `/bin/bash ts.sh --test` -> 32 pass, 0 fail. `npx tsc -b`, both `tsc -p` projects and `npx vite build` pass.
- Not run: the manual drag test in the app (folder from Finder onto a card label / progress bar, then a normal reorder by the handle). Please do this one by hand.

---

<a id="sc-02"></a>
### SC-02 - Config file content is never validated

**Status:** solved (2026-12-09) | **Severity:** Critical | **Where:** `electron/src/renderer/tools/ConfigManager.ts:14-32, 76-81, 131`, `electron/src/renderer/components/LogicComponent.tsx:33, 82-96`, `electron/src/renderer/components/ConfigFile.tsx:12-16`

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

**What was done.**

1. New pure validator `electron/src/renderer/tools/validateConfig.ts` (as proposed) with tests.
2. `ConfigManager.ts`: new `load()` returns validated data or a reason; `get()` returns validated data only; `getError()` added; the hook exposes `error`. The last path is restored on start only when the file exists and is a valid config. `set()` refuses to write while the file on disk is invalid, and refuses data that is not a valid config.
3. `ConfigFile.tsx` / `ConfigComponent.tsx` / `ConfigFile.css`: an invalid file shows the reason in red under "Active Configuration" and "Next Step (Execute)" is hidden. `Wizard.tsx`: step 2 is disabled and Start is blocked while the config is invalid; if the file becomes invalid while step 2 is open, the wizard falls back to step 1.
4. `main.ts` `file:read-json-sync` returns `{ exists, data, error }`. A syntax error is reported ("File is not valid JSON: ...") instead of being treated as an empty config. A missing file and a file with only whitespace are a valid empty config. Typings updated in `preload.ts` and `vite-env.d.ts`.
5. New `ErrorBoundary.tsx` around `<Wizard />` with a "Forget config file" button. `setPath(null)` now also clears the persisted path in `last-config-path.json`.
6. `handleUpdateItem` is typed `Partial<MainOptionalTypes>` instead of `any`.
7. `tsconfig.app.json` excludes `src/renderer/**/*.test.ts` from the app build.

**Verification.**

- Run: `electron/src/renderer/tools/validateConfig.test.ts` (5 tests: null, object, `[null]`, wrong types, valid with extra keys), `/bin/bash ts.sh --test` -> 32 pass, 0 fail. `npx tsc -b`, both `tsc -p` projects and `npx vite build` pass. ESLint went from 49 errors to 44, no new ones.
- Not run: the manual checks in the app (select `electron/package.json` and a file containing `[null]`: error shown, file untouched, restart opens on step 1).

**Left open.** `ConfigFile.handleExistingFileChange` still ignores a non-`.json` file silently (no message). Write failures are still silent - that is SC-10.

---

<a id="sc-03"></a>
### SC-03 - Row results stick to the wrong rows after editing

**Status:** solved (2026-12-10) | **Severity:** High | **Where:** `electron/src/renderer/components/Wizard.tsx:26, 63-71, 120-124`, `electron/src/renderer/components/LogicComponent.tsx:26-56, 98`

**Problem.** `rowStates` is `Record<number, RowState>` keyed by array index and is only cleared by the Reset button. After a run finishes the list is editable again. "Add New Entry" prepends at index 0, so every result shifts down by one: the new empty row shows "FINISHED" with someone else's log, and a red "ERROR OCCURRED" frame moves to a healthy entry. Remove and reorder do the same. `key={index}` in `LogicComponent.tsx:98` also makes per-card UI state (expanded logs, log height, open delete modal) follow the position instead of the entry.

**Fix (small).** Clear results whenever the entry list changes after a run. In `Wizard.tsx` pass a callback `onConfigMutated={() => { setRowStates({}); setIsFinished(false); }}` to `LogicComponent`, and call it at the top of `handleAddItem`, `handleRemoveItem`, `handleMoveItem` and `handleUpdateItem`. This matches `PLAN.md` ("once user starts interacting with anything, reset all states").

**Fix (better, optional).** Give each entry a stable runtime id (a `WeakMap<object, string>` does not survive the JSON round trip, so keep a parallel `ids: string[]` array in `LogicComponent` that is updated by the same add/remove/move operations) and use it as `key` and as the `rowStates` key.

**Verify.** Run a batch, then press "Add New Entry": all rows return to "WAITING IN QUEUE", no log is shown on the new row.

**What was done.** The small fix.

- `Wizard.tsx`: new `clearResults()` (drops `rowStates` and the "finished" tick), passed to `LogicComponent` as `onConfigMutated`.
- `LogicComponent.tsx`: every change of the list goes through one local `setConfig` wrapper which calls `onConfigMutated()` first, so add, remove, reorder and edit of an entry all clear the results of the previous run.

**Verification.**

- Run: typecheck (`tsc -b`, main, preload), `vite build`, unit tests 44 pass.
- Not run: the manual check in the app (run a batch, press "Add New Entry": all rows back to "WAITING IN QUEUE").

**Left open.** The "better" variant (stable id per entry) was not done: `key={index}` stays, so the per-card UI state (expanded logs, height of the log panel, open delete dialog) still follows the position after a reorder.

---

<a id="sc-04"></a>
### SC-04 - No pre-flight validation before Start

**Status:** solved (2026-12-10) | **Severity:** High | **Where:** `electron/src/renderer/components/Wizard.tsx:29-40, 53-59`, `electron/src/renderer/components/LogicComponent.tsx:191-203`, `electron/src/main/main.ts:247-271`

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

**What was done.**

1. New `electron/src/main/preflight.ts` (no electron import, unit tested): `detectOverlap()`, `overlapMessage()`, `preflight(entries)`. Existing paths are compared by `fs.realpathSync.native`, so symlinks are seen as the same folder.
   - problems: source / destination not set, not absolute, does not exist, is a file, overlap (same, one inside the other).
   - warnings: source is empty while delete is enabled; the same destination used by more entries when one of them deletes.
   - A path with a colon which is not absolute is treated as rclone remote and not checked on disk (the same rule as the frozen tools). `C:\...` is absolute on Windows, so it is checked.
2. `main.ts`: IPC `sync:preflight`. `sync:start` runs the same checks for its entry right before rclone and ends the row with "Not started: ..." when they fail. The code 7 translation reuses `detectOverlap`.
3. `preload.ts` + both typings: `window.electronAPI.preflight(entries)`.
4. `Wizard.tsx`: preflight runs with the existence checks (now `Promise.all`, stale answers are ignored by a request counter; this is SC-19 item 6). It also runs again when the window gets the focus back, so a drive connected in the meantime unblocks Start without pressing Reset. `startSync` does not start when the fresh check finds a problem.
5. `LogicComponent.tsx`: Start is disabled while any entry has a problem, with a red line next to the buttons saying how many entries. `RowCRUDComponent.tsx`: problems (red) and warnings (orange) are listed in the card above the progress bar.

**Verification.**

- Run: `electron/src/main/preflight.test.ts`, 12 tests on real temporary directories (overlap both ways, `/a/b` vs `/a/bc`, symlink, missing, file, relative, empty source with delete, shared destination). `/bin/bash ts.sh --test` -> 44 pass, 0 fail. Typecheck, `vite build` pass; ESLint 43 errors (was 44), no new ones.
- Not run: the manual checks in the app (entry with empty destination: Start disabled and the card says why; source `/a/b` with destination `/a`: blocked).

**Left open.** Warnings are only shown in the cards. The confirmation before a run with delete, where they should be repeated, is SC-05.

---

<a id="sc-05"></a>
### SC-05 - No confirmation before a destructive (delete) run

**Status:** solved (2026-12-10) | **Severity:** High | **Where:** `electron/src/renderer/components/Wizard.tsx:53`, `electron/src/renderer/components/RowCRUDComponent.tsx:404-462`, existing `ConfirmationModal.tsx`

**Problem.** "Enable Destructive Delete" turns the entry into `rclone sync`, which deletes everything in the target that is not in the source. The only explanation is a hover popover, and Start launches all entries immediately. `PLAN.md` asked for "proper warnings if sync mode will be selected"; removing a config row needs a confirmation today, deleting real files does not.

**Fix.** In `Wizard.tsx`, when Start is clicked and at least one entry has `delete: true` (or preflight from SC-04 returned warnings), open the existing `ConfirmationModal` (`type="delete"`) instead of starting:

- title: "Start sync with delete enabled?"
- message: "Files in the destination that do not exist in the source will be permanently deleted for these entries:"
- items: one line per destructive entry, `source -> target`, plus any preflight warnings
- confirmLabel: "Start", cancelLabel: "Cancel"

Start the batch only from `onConfirm`. Also make the label on the button reflect the content: "Start Copy" when no entry deletes, "Start Sync" otherwise.

**Verify.** One entry with delete ticked: Start opens the modal listing that entry; Cancel leaves everything idle.

**What was done.** Not with the existing `ConfirmationModal`, as proposed above, but (on request) with the modal of the `popover-react-modal-dialog` skill.

- `electron/src/renderer/components/popover/`: `PopoverModal.tsx`, `modal.js`, `modal.d.ts` copied unchanged from the skill (the directory is ignored by ESLint, it is third party code).
- New `StartConfirmation.tsx` + `StartConfirmation.css`: dialog "Run in destructive (delete) mode?" listing every entry with delete (number, source, destination) and, under each, its pre-flight warnings from SC-04. Buttons: No (has the focus when the dialog opens) and Yes (red). Esc and the x also mean No; a click on the backdrop does not close it.
- `Wizard.tsx`: the Start button calls `requestStart()`: fresh pre-flight, then the dialog when at least one entry has delete enabled, otherwise the batch starts right away. The batch with delete starts only from the Yes button of the dialog.
- `LogicComponent.tsx`: the button reads "Start Copy" when no entry deletes and "Start Sync" otherwise.

**Verification.**

- Run: typecheck, `vite build`, unit tests 44 pass, ESLint 43 errors (unchanged).
- Run in the real app (a separate instance on temporary folders, driven by a script, 2026-12-10, with the first labels Cancel / Start): Start opens the dialog listing the entry; Cancel closes it and the extra file in the destination stays; Start again and confirm: the row finishes, the file from the source is copied and the extra file is deleted.
- Not run again after the buttons were renamed to No / Yes and the focus was moved to No.

**Left open.** `ConfirmationModal` is still used for removing an entry (`RowCRUDComponent.tsx`), so the app has two looks of dialogs now.

---

<a id="sc-06"></a>
### SC-06 - rclone cannot be stopped and survives closing the app

**Status:** solved (2026-12-10) | **Severity:** High | **Where:** `electron/src/tools/driveCompression.ts:83` (frozen dir), `electron/src/main/main.ts:69-71, 184-286`, `electron/src/renderer/tools/driveCompressionMultiple.ts`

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

**What was done.**

1. Frozen dir, the two changes proposed above and nothing else: `commonTypes.ts` got the optional `signal?: AbortSignal`, `driveCompression.ts` passes it to `spawn` and guards `end()` against being called twice (after abort both `error` and `close` are emitted). Without `signal` the behaviour is the same as before.
2. `main.ts`: one `currentJob` (abort controller + "stopped by user" flag). `sync:start` refuses a second job while one is running and passes the signal. New IPC `sync:stop`. All `event.sender.send` calls go through a helper which checks `isDestroyed()`. A killed job ends with "Stopped by user" (or "Stopped: the application was closed") and skips the error translation.
3. `main.ts`: `will-quit` kills the running rclone. The window `close` event (also Cmd+Q) asks "A sync is running. Stop it and quit?" with "Stop and quit" / "Keep running"; "Keep running" (the default, also Esc) cancels the closing.
   `will-quit`, not `before-quit` as proposed: `before-quit` fires before the windows are asked to close, so it would kill rclone before the user could answer "Keep running".
4. Renderer: `stopSync` in preload and both typings. Red "Stop" button next to Start while a sync runs ("Stopping..." after the click). The loop in `renderer/tools/driveCompressionMultiple.ts` asks before every entry whether to stop. New row states: `stopped` ("STOPPED BY USER AT n%", orange bar, no red error frame) and `skipped` ("SKIPPED - NOT STARTED") for the entries which were never started.

**Verification.** Run in the real app (separate instance on temporary folders with 40 000 / 60 000 small files, driven by a script, 2026-12-10):

- Stop: row 1 was at "SYNCING: 35%" with one rclone process; after Stop: "STOPPED BY USER AT 40%", row 2 "SKIPPED - NOT STARTED", no rclone process, the number of files in the destination did not grow any more (6699, same one second later), nothing was copied for row 2, Start was enabled again.
- Close during a sync, answer "Keep running": the window stayed and rclone kept running. Close again, answer "Stop and quit": the app quit and no rclone process was left; the destination did not grow after the quit.
- The system dialog itself was replaced by a stub returning the answer, so its look was not seen. Windows was not tested (there the process is terminated, not asked to stop).
- Unit tests 44 pass, typecheck and build pass.

---

<a id="sc-07"></a>
### SC-07 - Progress bar and logs freeze during large files

**Status:** solved (2026-12-10) | **Severity:** High | **Where (frozen dir):** `electron/src/tools/generateRcloneParams.ts:41, 86`, `electron/src/tools/driveCompression.ts:26, 96-112`, `electron/src/tools/LogBufferer.ts:29, 46-48`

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

**What was done.** All in the frozen dir `electron/src/tools`, as the item requires.

1. `generateRcloneParams.ts`: `-P` removed from the flags (type, value, comments), the four expectations in `generateRcloneParams.test.ts` updated.
2. New `parseProgress.ts` with `parseProgressPercent(line)` and `isStatsLine(line)` + `parseProgress.test.ts` (5 tests, real lines of rclone 1.73.0). The regex is not anchored to the start of the line any more, but it is stricter than the one proposed above: both sizes have to be "number unit", so a file name containing `, 50%,` is not taken for stats.
3. `driveCompression.ts`: every complete line is checked for progress directly in `handleData` (also when no `log` callback is given). `LogBufferer.setLastLinesCallback` ("last 3 lines, only when at least 3") is not used any more; `LogBufferer.ts` itself was not changed.
4. Optional step 4 done: the once-per-second stats lines are not forwarded to the log (they are the progress bar). The lines about files, notices and errors are.
5. Root `stream.ts`: the same regex.

**Verification.**

- Raw rclone, 24 MiB file, `--bwlimit 6M`, without `-P`: one complete line per second (25%, 50%, 75%, 100%).
- New end to end scenario "progress: the bar moves during one large file" (`electron/e2e/harness.mjs`): in the real app the row showed 0%, 25%, 50%, 75% while one 24 MiB file was copied, the file is complete, the log has "big.bin: Copied" and no stats lines. With `-P` put back (in the compiled output only) the same scenario fails with only 0% seen.
- `xx e2e`: 41 checks in 7 scenarios pass (the Stop scenario too, it depends on the progress). Unit tests 49 pass.

**Notes.**

- On one APFS volume rclone "clones" a file instantly (server-side copy) whatever the limit is, so there is nothing to see. The scenario sets `RCLONE_LOCAL_NO_CLONE=true` and `BWLIMIT=6M` for its run. In real use this means: a copy inside one volume shows 0% and then FINISHED, which is correct.
- Not done (item 5 above, known limitation): the percentage can go down while rclone is still discovering files.

---

<a id="sc-08"></a>
### SC-08 - Logs grow without limit and slow the UI

**Status:** solved (2026-12-10) | **Severity:** Medium | **Where:** `electron/src/renderer/components/Wizard.tsx:86-95`, `electron/src/renderer/components/RowCRUDComponent.tsx:40-44, 593, 627-628`, `electron/src/main/main.ts:187, 216, 274-276`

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

**Options which were considered** (discussed before the work, 2026-12-10):

| # | Option | Decision |
|---|--------|----------|
| 1 | Cap the log: keep only the last N lines per entry | **done** |
| 2 | Do not go through React state on every chunk: keep lines outside of React, write the text straight to the DOM a few times per second | **done** |
| 3 | Do not render logs nobody looks at (expand only on error / on click) | not done - logs still open by themselves when an entry runs, but nothing is rendered while they are collapsed |
| 4 | Virtualised list (only visible lines in the DOM) | not done - not needed with a cap of 2000 lines; it would also fight with line wrapping |
| 5 | Full log to a file, the app shows only the tail, "Open full log" | not done - **open question**, see below |
| 6 | Fewer lines at the source (rclone without `-v`) | not done - frozen dir, and the per-file trail would be lost |
| 7 | Canvas / terminal emulator (xterm.js) | not done - heavy dependency for a status log; selection, copy and search would depend on the library |

**What was done.**

1. New `electron/src/renderer/tools/logStore.ts` (pure, unit tested): one store for the logs of all entries, outside of React state. `append(index, chunk)` splits the chunk into lines, keeps the last `MAX_LINES = 2000` per entry and counts the dropped ones. Trimming is done with a slack of 10% so a big array is not spliced on every line. `subscribe(index, listener)`, `get`, `total`, `clear`.
2. New `electron/src/renderer/components/LogView.tsx`:
   - `LogView` subscribes to the store and writes the text to the DOM itself (`textContent`), at most every 250 ms, however many chunks arrived. When lines were dropped the first line says so: `... N older lines are not shown (the last 2000 are kept) ...`.
   - It follows the end of the log only while the user is at the bottom. Scrolling up to read no longer gets pulled back down on every update (before: forced scroll on every chunk).
   - `LogCount` is the number next to "Show Logs": all lines the entry produced, refreshed at most twice per second. Before it counted chunks, not lines.
3. `Wizard.tsx`: `RowState` has no `logs` any more. The `log` callback appends to the store and changes React state only once per entry (when its status becomes "running"), not on every chunk. The store is cleared on Start, on Reset and when the list of entries is edited.
4. `RowCRUDComponent.tsx` renders `<LogView>` / `<LogCount>`, the forced auto-scroll effect is gone.
5. `main.ts`: only the last 20 lines are kept for the context of an error (before: every chunk of the whole job).

Result: memory per entry is bounded (2000 lines), a chunk of the log causes no React render, and the cost of a repaint does not grow with the length of the run.

**Found on the way: a race at the start of the app** (not part of this item, fixed with it). The repeated end to end runs failed about once in three: all folders of the entries marked as missing (red cross) although they exist, and Start "finishing" at once with nothing done. Cause: `useConfigManager` subscribed to the config in `useEffect`, so a change between the first render and the subscription was missed for good. The last config path is restored asynchronously right after the start, which sometimes fell exactly there: `Wizard` then kept the empty config of its first render while the path was already set. Fix in `ConfigManager.ts`: the hook uses `useSyncExternalStore` with a version counter. After it: six full runs in a row passed.

**Verification.**

- Unit tests: `logStore.test.ts` (6 tests: split of chunks, cap + dropped count, never much over the limit, one huge chunk, listeners, clear). `/bin/bash ts.sh --test` -> 55 pass.
- End to end, new scenario "log: only the last 2000 lines are kept and shown": 3000 files copied in the real app, the log has the notice + exactly 2000 lines, the counter shows 3002 and dropped + kept = counter.
- `xx e2e`: 46 checks in 8 scenarios, six runs in a row.
- Not measured: memory and speed on a really big run (100k files). The design bounds them, but no numbers were taken.

**Open question (option 5).** The lines before the last 2000 are gone, also for an entry which failed. If the complete log should be kept: write it to a file per run from main as a stream and add "Open full log". Not done because it needs a decision where the files live and when they are removed.

**Left open from the list above.** `LogBufferer` (frozen dir) still joins up to 100 ms of output into one chunk; harmless now, the store splits it again.

---

<a id="sc-09"></a>
### SC-09 - Errors are shown in developer language, no batch summary

**Status:** solved (2026-12-10) | **Severity:** Medium | **Where:** `electron/src/main/main.ts:234-285`, `electron/src/renderer/components/RowCRUDComponent.tsx:151-157, 632-634`, `electron/src/renderer/components/Wizard.tsx:114-117, 149-156`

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

**What was done.**

1. New `electron/src/main/humanizeError.ts` (pure) + `humanizeError.test.ts` (5 tests). First line = what happened in plain words, second line = `Details: <original message>`, nothing is hidden.
   - folder not found (`ENOENT ... stat '<path>'`), source / destination not set, a file where a folder is expected, no permission (`EACCES` / `EPERM`, not in the proposal above)
   - rclone exit codes 1 .. 10, one sentence each. Code 7 names the overlap when there is one (moved here from `main.ts`).
   - "Not started: ..." (pre-flight in main) and "Stopped by user" are left as they are, unknown messages too.
2. `main.ts`: the `catch` of `sync:start` uses it. "Not started: ..." is one line now (before: the reason was on the second line).
3. `RowCRUDComponent.tsx`: the first line of the error is shown in red under the progress bar of a failed entry. Details and the recent log lines stay in the log panel.
4. `Wizard.tsx` / `LogicComponent.tsx` / `Wizard.css`: after a batch a summary above the list: "Finished: 4 succeeded, 1 failed" (green / red / orange, with "stopped" and "not started" when Stop was used). Step 2 gets the tick only when every entry succeeded, otherwise a red "!".

**Verification.**

- Unit tests of `humanizeError` pass.
- End to end, new scenario "errors: reason in the card, summary of the batch, no tick on step 2": the destination of the second entry is removed while the first one copies. Result in the real app: first entry FINISHED, second ERROR OCCURRED with "Not started: Destination folder does not exist: ..." in the card, "Finished: 1 succeeded, 1 failed" above the list, "!" on step 2.
- Not seen in the real app: the texts for the rclone exit codes (only unit tested, no run produced such an exit).

---

<a id="sc-10"></a>
### SC-10 - Config write failures are silent, new config is not created

**Status:** solved (2026-12-10) | **Severity:** Medium | **Where:** `electron/src/renderer/tools/ConfigManager.ts:21-27, 88-97`, `electron/src/renderer/components/LogicComponent.tsx:26-56`, `electron/src/renderer/components/ConfigFile.tsx:18-31`, `electron/src/main/main.ts:173-181`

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

**What was done.** On request without automated tests, and the errors are shown as toasts (`popover-react-toast` skill), not as the banner proposed above.

1. `main.ts` `file:write-json-sync`: writes `<file>.tmp` and renames it over the target, returns `{ ok, error }` (typings in `preload.ts` and `vite-env.d.ts`). A read-only file is still refused: rename alone would have replaced it, so the write permission of the existing file is checked first.
2. `ConfigManager.ts`: `onError(listener)`. Reported: the config could not be saved, a change refused because the file on the disk is not a valid config any more, the last config path could not be remembered.
3. New `components/ConfigToasts.tsx` (mounted in `App.tsx`) shows those messages as a red toast, top right, 12 seconds. One toast updated in place, so ten clicks are not ten toasts.
4. `ConfigManager.create(path)` + `ConfigFile.tsx`: "Create New Configuration" writes `[]` to the chosen file at once, then selects it. So the file exists before the first entry, the app finds it after a restart, and an existing file the user agreed to replace is really replaced.
5. Also a toast for a selected / dropped file which is not `.json` (was ignored silently, left open in SC-02).
6. Toast files copied unchanged from the skill to `components/popover/`: `toast.js`, `toast.d.ts`, `toast.css`, `ToasterContextProvider.tsx`. The provider wraps the app in `main.tsx`.

**Verification.** One manual-style run in the real app (script, temporary folders, not kept as a test):

- Config file `chmod 444`, "Add New Entry": toast "Could not save the config file ...: EACCES: permission denied", the file unchanged, no `.tmp` left, no entry added in the list.
- "Create New Configuration": the file is created with `[]`, shown as the active configuration and stored as the last path.
- Not run: a write failing in the middle (full disk), and the look of the toast was not reviewed by eye.

---

<a id="sc-11"></a>
### SC-11 - Windows paths skip validation

**Status:** solved (2026-12-10) | **Severity:** Medium | **Where (frozen dir):** `electron/src/tools/generateRcloneParams.ts:46-50`

**Problem.** `processPath` returns early for anything containing `:` ("assume it's a remote"). Every Windows path (`C:\Users\...`) contains a colon, so on Windows none of the checks run: not absolute, does not exist, is a file. The run still works for valid paths because rclone understands drive letters, but invalid ones fail later with a raw rclone message, and the behaviour differs from macOS. The UI offers no way to enter a remote at all (paths come from the OS folder picker or drag & drop), so the remote branch is only reachable by hand-editing the JSON.

**Fix.**

```ts
const isWindowsDrivePath = (p: string) => /^[a-zA-Z]:[\\/]/.test(p) || p.startsWith("\\\\");
if (p.includes(":") && !isWindowsDrivePath(p)) return p; // rclone remote
```

Add tests for `C:\\dir`, `c:/dir`, `\\\\server\\share\\dir` and `remote:bucket/path`. Because `path.isAbsolute` is platform dependent, call `path.win32.isAbsolute` for the drive-letter case so the test passes on the Linux CI runner; skip the `fs.statSync` part of those tests when `process.platform !== "win32"`.

Decide separately whether remotes should be supported in this app at all. If not, the simplest rule is "local absolute paths only" and the remote branch can go.

**Verify.** New unit tests pass on CI; on Windows a non-existing `C:\nope` gives the same "folder not found" error as on macOS.

**What was done.** Frozen dir.

- `generateRcloneParams.ts`: exported `isWindowsDrivePath(p)` (`C:\\dir`, `c:/dir`, `\\\\server\\share`). Such a path is no longer taken for an rclone remote, so "absolute", "exists" and "is a directory" are checked for it. The absolute check uses `path.win32.isAbsolute` for these paths, so it gives the same answer on every system.
- `generateRcloneParams.test.ts`: two tests (drive paths and UNC which do not exist throw ENOENT; `remote:bucket/path` is returned unchanged).
- `main/preflight.ts` uses the same function, so the checks before Start agree with the tools.

**Verification.** Unit tests pass on macOS. **Not run on Windows**: there is no Windows machine in the tests, the behaviour there is derived from the code.

**Left open.** Whether rclone remotes should be supported at all (the UI can't enter one) was not decided, the remote branch is still there.

---

<a id="sc-12"></a>
### SC-12 - Unused remote script loaded from a CDN

**Status:** solved (2026-12-10) | **Severity:** Medium | **Where:** `electron/index.html:8-12`, `electron/public/ace-web-component.js` (867 lines)

**Problem.** `index.html` loads `/ace-web-component.js` with `data-main-ace="https://cdnjs.cloudflare.com/ajax/libs/ace/1.43.3/ace.min.js"`. No `<ace-editor>` element or import exists anywhere in `electron/src`. It is shipped in every build, and if the loader ever fetches the URL the app executes third-party code inside a window that has file read/write IPC (see SC-13). It also ties a local-only tool to the network.

**Fix.** Delete the `<script>` block from `electron/index.html` and delete `electron/public/ace-web-component.js`. If a JSON editor for the config is planned, bundle Ace through npm instead of a CDN.

**Verify.** `npm run build` passes, app starts with the network disabled, DevTools Network tab shows no external requests.

**Decision.** Two routes were on the table: A) remove it, B) keep Ace and serve it locally (the `ace-builds` package, the right one of its four builds copied whole next to the loader). Chosen on 2026-12-10: **A, remove**. Ace is not used by any screen of the app.

**What was done.**

- The `<script src="/ace-web-component.js" data-main-ace="https://cdnjs...">` block removed from `electron/index.html`.
- `electron/public/ace-web-component.js` deleted (867 lines).

**Verification.**

- No reference to `ace-web-component`, `cdnjs` or `data-main-ace` is left in `electron/src`, `electron/index.html`, the built `electron/dist` and `.github`.
- Build passes, `xx e2e` passes (51 checks in 9 scenarios): the app starts and works without the script.
- Not done: the check in DevTools (Network tab) that the running app makes no external request at all.

**Left open.** `CommandModal.tsx` (dead code of WebMCompressor, listed in SC-14) still contains an `<ace-editor>` tag. Nothing renders that component; with the loader gone the tag would be an empty unknown element.

---

<a id="sc-13"></a>
### SC-13 - Electron security hardening

**Status:** solved (2026-12-10) | **Severity:** Medium | **Where:** `electron/src/main/main.ts:14-16, 34, 136, 148-150, 158-181`, `electron/index.html`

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

**What was done.** All six points.

1. `main.ts`: the three `no-sandbox` switches and `webSecurity: false` removed, `sandbox: true` added.
2. File access of the page narrowed. The generic `file:read-json-sync` / `file:write-json-sync` (any path) and `app:getUserDataPath` are gone. New: `config:read-sync`, `config:write-sync`, `config:get-last-path`, `config:set-last-path`, `config:approve-dropped`.
   - Main keeps the set of approved config files: picked in the open / save dialog, dropped on the window, or restored from the previous start. Only `.json`. Everything else is refused.
   - A dropped file is approved by the preload script from the real `File` object of the drop (`getPathForConfigFile`), so the page can't approve a path it made up. This is stricter than the `config:approvePath` proposed above.
   - The last-path file is handled completely in main, the renderer never sees its path. `ConfigManager` restores the last config synchronously now (which also removes the timing behind the race fixed with SC-08).
3. `openExternal`: only `https:` and only `github.com` / `rclone.org` (and their subdomains).
4. `execFile(rclonePath, ["version"])` instead of `exec` with a string.
5. Content-Security-Policy as a `<meta>` tag, added only to the production build by a small plugin in `vite.config.ts`: `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'`. Dev mode has no CSP (hot reload of Vite needs inline scripts and a websocket).
6. `setWindowOpenHandler` denies every new window, `will-navigate` is refused unless the url is the app itself.

**Verification.** New end to end scenario "security" in the real app (macOS arm64, built app):

- `readJsonSync`, `writeJsonSync`, `getUserDataPath` are not in `window.electronAPI`.
- Writing a `.json` the user did not pick is refused and the file is not created; reading it gives nothing; it can't be stored as the last config. The picked config can still be written.
- `window.open` returns null and no second window appears; `location.href = "https://example.com/"` leaves the app where it was.
- `new Function(...)` is blocked and an injected inline script does not run (CSP).
- Scenario "no errors in the console": no CSP violation or other error during all the other scenarios.
- The whole suite passes with the sandbox on.

**Not verified.** macOS x64, Windows, the packaged (dmg / exe) app and dev mode (`xx "app dev"`) were not run after this change. The old comment said the sandbox was switched off "to prevent crashes on macOS": no crash on macOS arm64. If one returns elsewhere, add back only the one switch which fixes it.

**Left open.** `sync:start`, `directory:exists`, `directory:reveal` and `sync:preflight` still take any path from the page. That is what the app does for a living (the user picks folders), narrowing it would need the same "approved by a dialog or a drop" bookkeeping for directories.

---

<a id="sc-14"></a>
### SC-14 - Dead code and leftovers from WebMCompressor / single mode

**Status:** solved (2026-12-10) | **Severity:** Low | **Where:** see list

**Problem.** The app renders `App -> NewComponent -> Wizard -> ConfigComponent / LogicComponent -> RowCRUDComponent`, plus `Footer`, `ConfigFile`, `DropzoneFile`, `DropzoneDirectory`, `ConfirmationModal`. Everything below is not reachable from `App.tsx` but is still compiled, linted (it accounts for a good part of the 49 errors) and shipped.

Not referenced by the running app:

- Single-pair UI: `PreviousComponent.tsx`, `DirectorySelector.{tsx,css}`, `DirectoryDisplay.{tsx,css}`, `DeleteModeToggle.{tsx,css}`, `SyncProgress.{tsx,css}`, `LogViewer.{tsx,css}`, `StatusModal.{tsx,css}`
- WebMCompressor: `FileList.{tsx,css}`, `EditModal.{tsx,css}`, `GlobalSettings.tsx`, `SettingsForm.{tsx,css}`, `CommandModal.{tsx,css}` (its `<ace-editor>` has no script behind it since SC-12), `RejectionModal.{tsx,css}`, `renderer/types/index.ts`, `renderer/columnWidths.ts`
- Since the move to gcp-css and the popover modal (2026-12-10): `ConfirmationModal.{tsx,css}`, the `.aws-button*` and `.modal-*` rules in `index.css`, `.next-step-button` / `.create-new-button` in `ConfigFile.css`, `.wizard-button` in `Wizard.css`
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

**Decision.** "remove" (2026-12-10), taken as: everything listed, including the single-pair UI (`PreviousComponent.tsx` and its children). It still exists on branch `main`.

**What was done.**

- Deleted, single-pair UI: `PreviousComponent.tsx`, `DirectorySelector`, `DirectoryDisplay`, `DeleteModeToggle`, `SyncProgress`, `LogViewer`, `StatusModal` (each `.tsx` + `.css`).
- Deleted, WebMCompressor: `FileList`, `EditModal`, `SettingsForm`, `CommandModal`, `RejectionModal` (`.tsx` + `.css`), `GlobalSettings.tsx`, `renderer/types/index.ts`, `renderer/columnWidths.ts`.
- Deleted, replaced since: `ConfirmationModal.{tsx,css}` (the popover modal is used).
- Deleted, main: `main/bins.ts`, `main/types.d.ts`.
- Deleted, packaging: `electron/setup.json` and its three references (`build.files` in `electron/package.json`, artifact paths in `pipeline.yml` and `release.yml`); dependencies `@ffmpeg/ffmpeg`, `@ffmpeg/util` (lockfile: removals only).
- Deleted, repo: `electron/Gemini_Generated_Image_uz0gi6uz0gi6uz0g.png`, root `stream.ts`, root `yarn.lock`.
- Unused CSS rules removed (found by comparing class names with the remaining components): `.aws-button*`, `.modal-*`, `.close-btn` in `index.css`; `.next-step-button`, `.selected-config-info` in `ConfigFile.css`; `.wizard-button`, `.wizard-footer` in `Wizard.css`; six leftovers in `NewComponent.css`; `.separator` in `Footer.css`.
- `public/download.html` is no longer tracked (it is generated by the pages workflow and `/public/` is in `.gitignore`). The file stays on the disk.
- `ffmpeg*.log` removed from `.gitignore`; comments in `electron/test-closest-to-ci-cd.sh` name LaymanSyncBulk and rclone.
- Typo `configWizzardStep` -> `configWizardStep`.

**Verification.** All typechecks, lint, unit tests and `xx e2e` pass after the removal. `npm ci --dry-run` accepts the lockfile.

**Not done.** `NewComponent` was not renamed nor inlined into `App.tsx` (it holds the drop guard and the error boundary now, and `PLAN_MULTIPLE.md` refers to it by name). `PLAN.md` got a note that it is a historical document (SC-18), its text about WebM Compressor was left.

---

<a id="sc-15"></a>
### SC-15 - Lint is red and not part of CI

**Status:** solved (2026-12-10) | **Severity:** Low | **Where:** `electron/eslint.config.js`, `.github/workflows/pipeline.yml` (job `test-and-build`), many files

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

**What was done.**

1. SC-14 first, as proposed.
2. New `electron/src/shared/electronApi.ts`: the one definition of `window.electronAPI`. `preload.ts` implements it (the object given to `contextBridge` has that type), `vite-env.d.ts` declares the window with it. The progress payload is `ProgressData`, no `any`.
3. Renderer and main fixed: `any` replaced, unused variables removed, the auto-expand of logs is derived from the status (only the click of the user is state), helpers of `Tip.tsx` moved to `tipTarget.ts` (a file with a component exports only components).
4. `electron/eslint.config.js`: ignores `dist`, `dist-electron`, `release`, `coverage`, `e2e/out`, `public` and the copied `components/popover`; a second block with node globals for `src/main`, `src/preload`, `src/tools`; for the frozen `src/tools` the two rules are warnings.
5. `pipeline.yml`: step "Lint" (`npm run lint`) before the unit tests. Locally: `xx lint`.

**Result.** `npm run lint`: 0 errors, 12 warnings (was 49 errors, 2 warnings). All 12 warnings are in `electron/src/tools`.

**Not done.** The optional `typecheck` script in CI (the build step already runs `tsc -b`). The 12 warnings in the frozen dir were not fixed.

---

<a id="sc-16"></a>
### SC-16 - No tests for renderer/main logic

**Status:** solved (2026-12-10) | **Severity:** Low | **Where:** `electron/src/renderer/tools`, `electron/src/main`

**Problem.** The four test files cover only `electron/src/tools`. The bugs in SC-01, SC-02, SC-03 and SC-04 all sit in untested glue code. `ts.sh --test` already runs any `*.test.ts` with node's runner, so adding tests costs nothing in tooling as long as the logic is in pure functions without `window`/`electron` imports.

**Update 2026-12-10.** End to end tests exist now: `xx e2e` (`electron/e2e/e2e.sh`, scenarios in `electron/e2e/harness.mjs`), also a job in `pipeline.yml` and `release.yml`. They start the real app and cover SC-02 .. SC-06 through the UI. What is left of this item are the unit tests below.

**Fix.** While fixing the items above, extract and test:

- ~~`validateConfig(raw)` (SC-02)~~ - done with SC-02 (`electron/src/renderer/tools/validateConfig.test.ts`).
- ~~`moveItem(list, from, to)` (SC-01)~~ - done with SC-01 (`electron/src/renderer/tools/moveItem.test.ts`).
- ~~`detectOverlap(source, target)` (SC-04)~~ - done with SC-04 (`electron/src/main/preflight.test.ts`).
- ~~`humanizeError(raw, ctx)` (SC-09)~~ - done with SC-09 (`electron/src/main/humanizeError.test.ts`).
- ~~`parseProgressPercent(line)` (SC-07)~~ - done with SC-07 (`electron/src/tools/parseProgress.test.ts`).

Place them next to the code (`*.test.ts`); check that `tsconfig.app.json` / `tsconfig.main.json` exclude `**/*.test.ts` so they are not bundled.

**Verify.** `/bin/bash ts.sh --test` shows the new suites; coverage threshold in `node.config.json` (60% lines) still passes.

**What was done.** Every function of the list is extracted and unit tested (each with the item which needed it):

| Function | File | Tests |
|----------|------|-------|
| `validateConfig` | `renderer/tools/validateConfig.ts` | 5 |
| `moveItem` | `renderer/tools/moveItem.ts` | 4 |
| `detectOverlap`, `preflight` | `main/preflight.ts` | 12 |
| `humanizeError` | `main/humanizeError.ts` | 5 |
| `parseProgressPercent`, `isStatsLine` | `tools/parseProgress.ts` | 5 |
| `LogStore` (not in the list) | `renderer/tools/logStore.ts` | 6 |

Test files are excluded from the builds (`tsconfig.app.json`, `tsconfig.main.json`, `tsconfig.electron.json`).

On top of that the end to end suite (`xx e2e`, `electron/e2e/harness.mjs`), which drives the real app and is what covers the glue code this item was about: 13 scenarios, 81 checks (config validation, security, tooltips, pre-flight, copy, delete dialog, preview, progress, log cap, errors and summary, Stop, console errors, close during a sync). In `pipeline.yml` and `release.yml`.

**Verification.** `/bin/bash ts.sh --test` -> 62 pass, coverage 94% of lines (threshold 60%). `xx e2e` -> 81 checks pass, run several times in a row.

**Not covered by any test.** Windows, the packaged app, drag & drop of real files and folders (a script can't drop a file), and the native dialogs themselves (replaced by stubs).

---

<a id="sc-17"></a>
### SC-17 - Dry-run preview (feature)

**Status:** solved (2026-12-10) | **Severity:** Low (suggestion) | **Where:** `electron/src/tools/generateRcloneParams.ts:97-100` (already supports it), `electron/src/main/main.ts`, `LogicComponent.tsx`

**Idea.** The tools add `--dry-run` when `process.env.DRY_RUN` is set. A "Preview (dry run)" button next to Start would let a user see what a delete-enabled entry would remove before doing it. That is the single most useful safety feature for this audience and pairs with SC-05.

**How.** Add `dryRun: boolean` to the `sync:start` payload. In main, set `process.env.DRY_RUN = "1"` before calling `driveCompression` and delete it in `finally` (works without touching the frozen dir because jobs run strictly one at a time; with unfreeze, pass it as a proper option instead). Mark the row as "PREVIEW FINISHED - nothing was changed" and keep the log expanded. Clear preview results before a real run.

**Verify.** Preview on a delete-enabled entry lists "Skipped delete as --dry-run is set" lines and the target folder is unchanged.

**What was done.**

- `main.ts`: `sync:start` takes `dryRun`. `process.env.DRY_RUN` is set right before the job starts and removed in `finally`. The tools read it synchronously when the job starts and jobs run one at a time, so the frozen dir needed no change.
- "Preview (dry run)" button next to Start (`LogicComponent.tsx`), disabled in the same cases as Start. No confirmation dialog for a preview: nothing can be deleted by it.
- A row of a preview shows "PREVIEW: n%" and "PREVIEW FINISHED - NOTHING WAS CHANGED", the summary says "Preview finished, nothing was changed: ...", and step 2 gets no tick. The log of each entry lists what would be copied and deleted. Results of a preview are replaced by the next run.

**Verification.** End to end scenario "preview" in the real app, entry with delete enabled and an extra file in the destination: no dialog, the extra file is still there, nothing was copied, the log has `--dry-run`, "extra.txt: Skipped delete as --dry-run is set" and "keep.txt: Skipped copy as --dry-run is set". The real run right after it copies and deletes (the dry run does not leak into it).

---

<a id="sc-18"></a>
### SC-18 - Docs and packaging metadata out of date

**Status:** solved (2026-12-10) | **Severity:** Low | **Where:** `README.md`, `PLAN.md`, `electron/package.json`, `RowCRUDComponent.tsx:334, 397`, `main.ts:82-84`

**Problem.**

- `README.md` describes the single source/destination app. The bulk workflow (config file, entries, order of execution, what delete does) and the JSON format are not documented; `electron/src/renderer/example.json` exists but is not linked.
- `electron/package.json`: `mac.category` is `public.app-category.video` (should be `public.app-category.utilities`); `hardenedRuntime: true` has no effect without signing; the `portable` Windows target is still built although the last commits say "no portable" (confirm which is intended, `.github/generate_download_helper/config.ts` still lists it).
- "Reveal in Finder" is shown on Windows too. `shell.showItemInFolder(dir)` opens the parent with the folder selected; for a directory `shell.openPath(dir)` (opens the folder itself) is usually what the user expects.
- `PLAN.md` is titled "WebM Compressor - Development Plan" and mentions "ffmpeg embedded in the app".

**Fix.** Add a "Bulk mode" section to the README with a screenshot, the config format and the meaning of `delete`; fix the category; decide on portable; expose `process.platform` through preload and label the button "Reveal in Finder" / "Show in Explorer".

**What was done.**

- `README.md`: new section "How it works (bulk mode)" (config file, entries, order, what delete does, preview, start, stop) and "Config file" with the format, a table of the fields and a link to `electron/src/renderer/example.json`. "Key Features" updated (many pairs, preview, checks before the start, stop; the look is the Google Cloud console, not AWS).
- `electron/package.json`: `mac.category` is `public.app-category.utilities`.
- The button is "Reveal in Finder" on macOS, "Show in Explorer" on Windows, "Open folder" elsewhere (`platform` exposed by the preload script). It opens the folder itself now (`shell.openPath`), not its parent with the folder selected.
- `PLAN.md`: title "LaymanSync - Development Plan" + a note that it is a historical document; "ffmpeg embedded" -> "rclone embedded".
- The name of the done file: settled earlier, it is `SUGGESTED_CHANGES_DONE.md`.

**Not done / needs a decision.**

- **Portable Windows build**: still built (`win.target` has `portable`) and still on the download page (`.github/generate_download_helper/config.ts`). The commit called "no portable" did not remove it, so it was left. Say if it should go.
- `hardenedRuntime: true` left as it is (no effect without signing, harmless).
- No screenshot of the bulk mode in the README (the video at the top is of the older version).
- The button label and `openPath` were not run on Windows.

---

<a id="sc-19"></a>
### SC-19 - Small robustness items

**Status:** solved (2026-12-10) | **Severity:** Low | **Where:** see each

1. **Final progress condition is inverted** - `main.ts:221`: the "pending" progress is sent only if 300 ms have passed since the last send, which is the case where nothing is pending. Track `lastProgressSentData` and send when `lastProgressData !== lastProgressSentData`. Cosmetic today because a finished row is drawn at 100%.
2. **Timers not cleared** - `DropzoneDirectory.tsx:54` and `DropzoneFile.tsx:54` start a 3 s `setTimeout` that is never cleared on unmount or on a second error. Keep the id in a ref and clear it.
3. **Dropzone duplication** - `DropzoneDirectory.tsx` and `DropzoneFile.tsx` are 95% identical; every instance also adds three `window` listeners. Extract a shared `useGlobalDragging()` hook (one listener set, shared state).
4. **No single-instance lock** - two app instances can run two batches over the same folders. Add `app.requestSingleInstanceLock()` and focus the existing window on `second-instance`.
5. **`file:exists` naming** - `main.ts:122` returns true only for directories; rename the channel and API to `directoryExists`.
6. ~~**Sequential existence checks**~~ - done with SC-04 (`Promise.all` + request counter in `Wizard.tsx`).
7. **Tools CLI entry (frozen dir)** - `tools/driveCompressionMultiple.ts:26` logs `process.argv` on import, line 39-44 swallows JSON parse errors and continues with an empty list, line 69 prefixes errors with the wrong file name. The file is compiled into the app by `tsconfig.main.json` although only the renderer copy is used.
8. **`accentColor`/inline styles** - `RowCRUDComponent.tsx` is 700 lines, mostly inline style objects recreated on every render. Moving them to `RowCRUDComponent.css` (the project convention per `PLAN.md`: raw CSS files) would halve the file. Do this last; it is pure refactoring.

**What was done.** All eight.

1. **Final progress**: `main.ts` remembers the progress the renderer really got and sends the last one at the end when it was held back by the throttle (the condition was inverted).
2. **Timers**: the 3 second error message of both dropzones clears its timer on a newer message and on unmount.
3. **Dropzone duplication**: new `renderer/tools/useGlobalDragging.ts`, one set of window listeners shared by all dropzones (before: three listeners per dropzone, two dropzones per entry). The two components were not merged into one.
4. **Single instance**: `app.requestSingleInstanceLock()`, a second start focuses the existing window. The lock belongs to the userData directory, so the end to end tests (their own userData) run next to the app.
5. **Naming**: the channel is `directory:exists`, the API `directoryExists`.
6. **Existence checks**: done with SC-04 (`Promise.all`, stale answers ignored).
7. **Tools CLI entry (frozen dir)**: `tools/driveCompressionMultiple.ts` no longer logs `process.argv` on import, a config which is not valid JSON is an error, the error prefix names the right file. The file is excluded from the build of the app (`tsconfig.main.json`, `tsconfig.electron.json`): only the renderer copy is used.
8. **Inline styles**: new `RowCRUDComponent.css`. The card gets state classes (`is-running`, `is-done`, `is-error`, `is-stopped`, `is-queued`, `is-syncing`), the progress and the height of the log are custom properties. The component went from about 650 to 450 lines. Left inline on purpose: the few overrides of gcp-css on buttons and on the checkbox (a class of this file would lose to its rules).

**Verification.** Typecheck, lint, unit tests and `xx e2e` (81 checks) pass. The card was compared by a screenshot before and after point 8: no visible difference.

**Not verified by a run.** Point 1 (needs a job ending within 300 ms of its last progress), point 2, the second-instance focus of point 4, and the drag highlight of point 3 (a script can't drag a real file over the window).
