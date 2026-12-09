# LaymanSync – suggested changes: done

Items from [SUGGESTED_CHANGES.md](SUGGESTED_CHANGES.md) that have been implemented. Numbers are the same as in that file.

| #   | Suggestion                                                               | Area | Severity | Status |
| --- | ------------------------------------------------------------------------ | ---- | -------- | ------ |
| 1   | UI stuck forever in "processing" when the run fails before rclone starts | main | critical | solved |
| 2   | rclone keeps running after the app is closed; no way to cancel a run | main / UI | critical | solved |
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

## 2. rclone keeps running after the app is closed; no way to cancel a run — status: `solved`

**Severity:** critical · **Where:** `electron/src/main/main.ts:68-70, 106-203`, `electron/src/tools/driveCompression.ts:47`

**What is wrong**

- The child process handle lives only inside `driveCompression()`. Nothing outside can stop it, so the UI has no Cancel button. A user who notices they picked the wrong destination in sync mode can only quit the app.
- Quitting does not stop rclone either. `window-all-closed` calls `app.quit()`, but a child started with `spawn` is not killed when the parent exits, so rclone continues copying **and deleting** in the background with no UI. (_Not verified at runtime_, but this is standard Node/OS behaviour on macOS and Windows.)
- After the window is gone, the still-running callbacks call `event.sender.send(...)` on a destroyed `webContents`, which throws "Object has been destroyed" inside the main process.

**Fix**

Keep the running child in the main process, add a `sync:cancel` IPC + Cancel button, kill the child on `before-quit`, and ask for confirmation when the window is closed during a run.

**Detailed fix**

1. Expose the child. Smallest change **(touches tools)**: let `driveCompression` accept an `AbortSignal` and pass it to `spawn(mainExec, args, { signal })`, or return `{ promise, kill }`. Alternative without touching `tools`: copy the ~15 lines of spawn code into `main.ts` and keep using `generateRcloneParams` and the parser from `tools`.
2. In `main.ts` hold `let currentRun: { abort: AbortController } | null`.
3. `ipcMain.on("sync:cancel", () => currentRun?.abort.abort())`. On abort report `sync:end` with a clear "Cancelled by user" message, not "exited with code null".
4. `app.on("before-quit", () => currentRun?.abort.abort())`.
5. `mainWindow.on("close", e => { if (currentRun) { e.preventDefault(); /* dialog.showMessageBox: "A copy/sync is running. Stop it and quit?" */ } })`.
6. Replace every `event.sender.send(...)` with a helper: `const send = (ch, data) => { if (!event.sender.isDestroyed()) event.sender.send(ch, data); }`.
7. Renderer: show a "Cancel" button in `SyncProgress` while `isProcessing`.

Note for the user-facing text: files already copied or deleted before a cancel stay as they are; rclone is safe to re-run afterwards.

**What was done**

- `electron/src/tools/driveCompression.ts` (change in `tools` approved by the user for this item): new optional option `signal?: AbortSignal`, passed to `spawn(mainExec, args, { signal })`. Three lines of code, existing callers are not affected.
- `electron/src/main/main.ts`:
  - `currentRun` holds the `AbortController` of the run in progress; `stopCurrentRun()` aborts it, which kills rclone.
  - New IPC `sync:cancel` calls `stopCurrentRun()`. The run then ends through the normal `sync:end` with `cancelled: true` and a message saying that already processed files stay and the operation can be run again.
  - `app.on("will-quit")` and `process.on("exit")` call `stopCurrentRun()`, so rclone never outlives the app.
  - Closing the window (or Cmd+Q) during a run is intercepted: a dialog "The copy/sync is still running" with "Keep running" (default) and "Stop … and quit".
  - All sends to the renderer go through a helper which checks `event.sender.isDestroyed()`.
  - A second `sync:start` during a run is refused (see the note in #3).
- `electron/src/shared/ipc.ts`, `electron/src/preload/preload.ts`: `cancelSync()` added to the API, `cancelled?: boolean` added to `SyncEndResult`.
- Renderer: "Cancel" button under the progress bar while a run is in progress (`SyncProgress.tsx`, `SyncProgress.css`), it changes to "Stopping..." until the run ends; the result modal is titled "Operation Cancelled" (`App.tsx`).

**Known leftovers (covered by other items)**

- After a cancel the bar is drawn like after a failure: red, at 100% (#16).
- On abort `driveCompression` calls `end` twice ("The operation was aborted", then "Process exited with code null"). `main.ts` uses only the first one, so nothing is shown twice (#19).

**Verification**

- Tested the kill mechanism against the real bundled rclone: started a copy of `electron/node_modules` through `driveCompression` with a signal, aborted after 2.5 s: `end` was called immediately, the promise resolved, and no rclone process was left running.
- `xx type` (all six groups), `eslint`, and the unit tests (22/22) pass.
- Not tested in the running app: the Cancel button, the dialog on closing the window, and quitting during a run. To check with `xx "app dev"`: start a copy of a big folder, press Cancel (expect "Operation Cancelled", no `rclone` in Activity Monitor); start again and close the window (expect the dialog; "Keep running" continues, "Stop … and quit" quits and leaves no `rclone` process).
- Not tested on Windows.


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

