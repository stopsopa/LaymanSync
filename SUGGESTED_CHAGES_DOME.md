# LaymanSync – suggested changes: done

Items from [SUGGESTED_CHANGES.md](SUGGESTED_CHANGES.md) that have been implemented. Numbers are the same as in that file.

| #   | Suggestion                                                               | Area | Severity | Status |
| --- | ------------------------------------------------------------------------ | ---- | -------- | ------ |
| 1   | UI stuck forever in "processing" when the run fails before rclone starts | main | critical | solved |
| 24  | Types are duplicated and `any` is used across the IPC boundary; lint fails, not in CI | code quality | low | solved |

---

## 1. UI stuck forever in "processing" when the run fails before rclone starts — status: `solved`

**Severity:** critical · **Where:** `electron/src/main/main.ts:119-152`

**What is wrong**

`driveCompression()` is an `async` function. Before it spawns rclone it calls `determineBinaryAbsolutePath()` and `generateRcloneParams()`, and both throw: missing binary, source directory no longer exists, destination exists but is a file. Because the function is `async`, such a throw becomes a rejected promise.

In `main.ts` that promise is created inside a `new Promise` executor and never awaited or caught:

```ts
await new Promise<void>((resolve, reject) => {
  driveCompression({ ... });   // returned promise is dropped
});
```

So the rejection is unhandled, `resolve`/`reject` are never called, the outer `await` never finishes, `sync:end` is never sent, and the renderer stays in `isProcessing = true`: spinner running, selectors hidden, Start button gone. The only way out is restarting the app.

A realistic trigger: the user picks a folder on an external drive, unplugs the drive (or renames the folder) and presses Start / "Start Copy Again". This is exactly the case `PLAN.md` asks for under "wrap final call … with try catch … show modal with the error message".

**Fix**

Forward the rejection: `driveCompression({...}).catch(reject)`.

**Detailed fix**

```ts
await new Promise<void>((resolve, reject) => {
  driveCompression({
    ...
    end: (error, duration) => {
      if (error) reject({ error, duration });
      else { event.sender.send("sync:end", { error: null, duration }); resolve(); }
    },
  }).catch(reject); // <- pre-spawn errors now reach the catch block below
});
```

The existing `catch (err)` block already handles a plain `Error` (`err.message`), so the user gets the normal error modal with e.g. "Source directory does not exist: …". Consider stripping the `generateRcloneParams.ts error:` prefix there, since it means nothing to the end user. Add a test for this path once #29 is done.

**What was done**

- `electron/src/main/main.ts`: added `.catch(reject)` to the `driveCompression({...})` call inside the `sync:start` handler. A throw before rclone is spawned now rejects the wrapping promise, lands in the existing `catch` block and is reported to the renderer through `sync:end`, so the normal error modal appears and the UI leaves the "processing" state.
- Nothing in `electron/src/tools` was changed.
- Not done (optional part of the suggestion): stripping the `generateRcloneParams.ts error:` prefix from the message shown to the user.

**Verification**

- `tsc -p tsconfig.main.json --noEmit` passes.
- Not tested in the running app (no rclone binary in `electron/bin` on this machine). To check manually: pick a source folder, delete or rename it, press Start; the error modal "Source directory does not exist" should appear instead of an endless spinner.

---

## 24. Types are duplicated and `any` is used across the IPC boundary; lint fails, not in CI — status: `solved`

**Severity:** low · **Where:** `electron/src/preload/preload.ts:44-58`, `electron/src/renderer/vite-env.d.ts`, `electron/src/renderer/App.tsx:11-16`, `electron/src/renderer/components/SyncProgress.tsx:4-9`, `electron/eslint.config.js`

**What is wrong**

- `window.electronAPI` is declared twice by hand (`preload.ts` and `vite-env.d.ts`); the two copies must be kept in sync manually.
- `ProgressData` is declared three times (`tools/driveCompression.ts`, `App.tsx`, `SyncProgress.tsx`).
- IPC payloads are `any` in the preload and in main, so a renamed field compiles and fails at runtime.
- `npx eslint .` currently reports **22 errors** (mostly `no-explicit-any`, two `ban-ts-comment`, two unused variables). Lint is not part of `pipeline.yml`, so it drifts.
- `eslint.config.js` ignores only `dist` (so `dist-electron` output is linted when present) and applies browser globals to main-process and tool files.

**Fix**

One shared types module for the IPC contract, typed listeners, fix the lint errors, and run lint in CI.

**Detailed fix**

- Create `electron/src/shared/ipc.ts` with `ProgressData`, `SyncStartOptions`, `SyncEndResult`, `ElectronAPI` and the channel names as constants. Import it with `import type` from main, preload and renderer (type-only imports are erased, so the preload's CommonJS build is not affected). Add `src/shared` to the `include` lists of the tsconfigs.
- `vite-env.d.ts`: `declare global { interface Window { electronAPI: ElectronAPI } }`; remove the copy from `preload.ts`.
- Replace `catch (error: any)` with `catch (error)` + `error instanceof Error ? error.message : String(error)`.
- `eslint.config.js`: `globalIgnores(['dist', 'dist-electron', 'release', 'coverage'])`; a second config block for `src/main`, `src/preload`, `src/tools` with `globals.node`.
- Add `npm run lint` to the `test-and-build` job after the tests.

**What was done**

- New `electron/src/shared/ipc.ts`: the one place that defines the IPC contract (`ProgressData`, `SyncStartOptions`, `SyncEndResult`, `ElectronAPI`). It is types-only on purpose, so it is erased at compile time in all three builds (main, preload, renderer).
- `preload.ts`: the exposed object is typed as `ElectronAPI`, listeners use `IpcRendererEvent` and the shared payload types; the hand-written copy of the `window.electronAPI` declaration is gone. No `any` left.
- `vite-env.d.ts`: `window.electronAPI` is declared as `ElectronAPI` from the shared file.
- `App.tsx`, `SyncProgress.tsx`: local copies of `ProgressData` removed, imported from the shared file.
- `main.ts`: `sync:start` options typed as `SyncStartOptions`; three small typed senders (`sendProgress`, `sendLog`, `sendEnd`) replace the untyped `event.sender.send(...)` calls, so a payload that does not match the contract no longer compiles; `catch (x: any)` replaced with narrowing (`instanceof Error`).
- `DirectorySelector.tsx`: `@ts-ignore` removed (see the note in #12). `CommandModal.tsx` (unused, see #23): `any` and `@ts-ignore` fixed so the file lints.
- `eslint.config.js`: ignores `dist`, `dist-electron`, `release`, `coverage`, `bin`; renderer files get browser globals and the React rules, main/preload/shared/tools get node globals.
- `tsconfig.app.json`, `tsconfig.electron.json`, `tsconfig.main.json`, `tsconfig.preload.json`: `src/shared` added to `include`.
- `.github/workflows/pipeline.yml`: new "Lint" step (`npm run lint`) in the `test-and-build` job, between the tests and the build.

**Differences from the suggestion**

- `src/tools` was not edited (frozen by `PLAN.md`). Its lint errors (`any`, unused variables) are handled by switching those two rules off for `src/tools/**` in `eslint.config.js`, with a comment saying to remove the block once `tools` may be changed.
- `ProgressData` still exists twice: in `src/tools/driveCompression.ts` (frozen) and in `src/shared/ipc.ts`. The shared file cannot import the one from `tools`, because that would pull node-only code into the renderer type-check. `main.ts` passes the value from `tools` into `sendProgress(data: ProgressData)`, so the compiler reports any drift between the two.
- Channel names were not turned into shared constants: the shared file has to stay free of runtime code to be safe for the CommonJS preload.

**Verification**

- `npx eslint .` → 0 problems (was 22 errors).
- `tsc -b`, `vite build`, `tsc -p tsconfig.main.json`, `tsc -p tsconfig.preload.json` all pass; the emitted `dist-electron/preload/preload.js` requires only `electron`.
- Unit tests: 22/22 pass.
- Not tested in the running app. The change is types and lint configuration only, with no intended change of behaviour; a quick `xx "app dev"` run (pick folders, start a copy, check progress, log and the result modal) confirms the IPC still works end to end.
- The new CI step has not run yet; it runs on the next push to `main`.

