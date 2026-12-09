# Suggested changes - done / put aside

Items moved here from [SUGGESTED_CHANGES.md](SUGGESTED_CHANGES.md) once they are solved or put aside. IDs are the same as in that file and are never renumbered.

Status: **solved** = implemented, **put aside** = deliberately not done (reason is given in the section).

| ID | Title | Status | Date | Severity | Short description |
|----|-------|--------|------|----------|-------------------|
| [SC-01](#sc-01) | Folder dropped next to a dropzone corrupts the config | solved | 2026-12-09 | Critical | Dropping a folder on a card outside the dropzone deleted the first entry, wrote `null` into the config and crashed the UI on every start. |
| [SC-02](#sc-02) | Config file content is never validated | solved | 2026-12-09 | Critical | Any `.json` that was not an array of entries crashed the app permanently and a foreign JSON file could be overwritten. |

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
