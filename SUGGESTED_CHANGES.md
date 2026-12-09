# LaymanSync – suggested changes

Review of the whole repository with focus on `electron/` (main process, preload, renderer, `src/tools`, build scripts, CI), read against `PLAN.md`.

**How this was checked**

- Read: `PLAN.md`, everything in `electron/src`, the shell scripts in `electron/`, `package.json`, the tsconfigs, both GitHub workflows, `README.md`.
- Ran: unit tests (`ts.sh --test` → 22/22 pass), `eslint .` (22 errors), `tsc -p tsconfig.app.json` (1 error, see #12), `tsc --noEmit` for main and preload (clean).
- Not run: the app itself and `rclone`. There is no binary in `electron/bin` on this machine and no system `rclone`, so everything about rclone's runtime behaviour comes from reading the code and from rclone's documented behaviour. Those places are marked _"not verified at runtime"_.

**Note on `electron/src/tools`**: `PLAN.md` says these modules must stay untouched. Items that would need a change there are marked **(touches tools)**; where possible an alternative outside `tools` is given.

## Status values

| Status   | Meaning                                              |
| -------- | ---------------------------------------------------- |
| `open`   | Not decided / not started yet                        |
| `parked` | Acknowledged, deliberately postponed or not doing it |
| `solved` | Implemented and verified                             |

When a status changes, update it in **both** places: the table below and the header of the item.

## Summary

| #   | Suggestion                                                                              | Area            | Severity | Status |
| --- | --------------------------------------------------------------------------------------- | --------------- | -------- | ------ |
| 1   | UI stuck forever in "processing" when the run fails before rclone starts                | main            | critical | open   |
| 2   | rclone keeps running after the app is closed; no way to cancel a run                    | main / UI       | critical | open   |
| 3   | A second run can be started while one is running (after window reload)                  | main            | high     | open   |
| 4   | Dropping a folder outside the dropzone navigates the window away from the app           | renderer / main | high     | open   |
| 5   | Directory picker built on `<input webkitdirectory>` is unreliable (and broken on Windows) | renderer      | high     | open   |
| 6   | Source/destination overlap is detected only after rclone fails, and only for sync       | main / UI       | high     | open   |
| 7   | Sync (delete) mode starts without confirmation and without a dry-run preview            | UI              | high     | open   |
| 8   | `DRY_RUN` / `BWLIMIT` environment variables silently change behaviour of the shipped app | tools          | high     | open   |
| 9   | Electron security hardening is switched off                                             | main            | high     | open   |
| 10  | `build.dmg.sh` puts the wrong-architecture rclone into one of the DMGs                  | build           | high     | open   |
| 11  | Downloaded rclone binary is not checksum-verified                                       | build           | high     | open   |
| 12  | Renderer type-check fails with current dependencies; two lockfiles disagree             | build           | medium   | open   |
| 13  | Log pipeline does not scale (one IPC message + full array copy per line, unbounded)     | main / renderer | medium   | open   |
| 14  | Log viewer forces scroll to bottom, user cannot read earlier lines during a run         | renderer        | medium   | open   |
| 15  | Per-second stats lines flood the log and the "Recent Logs" of the error modal           | main            | medium   | open   |
| 16  | Failed run is shown as "100%"; error dismissal does not reset the block as PLAN requires | renderer       | medium   | open   |
| 17  | Elapsed time freezes between percent changes; ETA is a crude extrapolation              | tools / renderer | medium  | open   |
| 18  | Only exit code 7 is explained; other rclone exit codes and signals are raw              | main            | medium   | open   |
| 19  | Output decoding can corrupt non-ASCII file names; `end` can be called twice             | tools           | medium   | open   |
| 20  | Progress throttle drops the last update instead of flushing it                          | main            | low      | open   |
| 21  | "Show in Finder" reveals the parent folder; label is macOS-only                         | main / renderer | low      | open   |
| 22  | rclone version is read through a shell string; `bins.ts` is dead code                   | main            | low      | open   |
| 23  | WebMCompressor leftovers are still in the repo and in the shipped app                   | cleanup         | medium   | open   |
| 24  | Types are duplicated and `any` is used across the IPC boundary; lint fails, not in CI   | code quality    | low      | open   |
| 25  | Electron code is compiled three times into the same output folder                       | build           | low      | open   |
| 26  | `version.json` is tracked in git but rewritten by every build                           | build           | low      | open   |
| 27  | `timeHumanReadable` can print `60.0s`                                                   | tools           | low      | open   |
| 28  | "contains a colon → remote" heuristic skips validation for every Windows path           | tools           | low      | open   |
| 29  | The progress parser and the main-process logic have no tests                            | tests           | medium   | open   |
| 30  | App lifecycle details: single instance, dead `activate` handler, window size, icon path | main            | low      | open   |
| 31  | Small UX / accessibility gaps in dropzone and modal                                     | renderer        | low      | open   |
| 32  | Shell scripts continue after failures; stale docs and comments                          | scripts / docs  | low      | open   |
| 33  | Nice to have: swap button, remembered folders, final transfer summary                   | feature         | low      | open   |

---

## 1. UI stuck forever in "processing" when the run fails before rclone starts — status: `open`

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

---

## 2. rclone keeps running after the app is closed; no way to cancel a run — status: `open`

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

---

## 3. A second run can be started while one is running (after window reload) — status: `open`

**Severity:** high · **Where:** `electron/src/main/main.ts:106`, `electron/src/renderer/App.tsx:22`

**What is wrong**

"Is a run in progress" is known only to the renderer (`isProcessing`). The default Electron menu is still present, so Cmd/Ctrl+R (and Vite HMR in development) reloads the renderer. After a reload `isProcessing` is `false` again while rclone is still running in the main process. The user sees an idle UI and can start a second rclone on the same folders; the log and progress events of both runs then mix into one view.

**Fix**

Make the main process the owner of the run state: refuse `sync:start` while a run exists, and let the renderer ask for the current state when it mounts.

**Detailed fix**

- Using `currentRun` from #2: at the top of the `sync:start` handler, `if (currentRun) { send("sync:end", { error: "A run is already in progress", duration: "0s" }); return; }`. Clear `currentRun` in a `finally`.
- Add `ipcMain.handle("sync:getState", () => ({ running: !!currentRun, options, lastProgress }))` and call it in the `useEffect` of `App.tsx` to restore `isProcessing`, the directories and the mode.
- Optionally remove the Reload entries from the production menu (`Menu.setApplicationMenu` with a reduced template). That alone is not enough, the guard in main is the real fix.

---

## 4. Dropping a folder outside the dropzone navigates the window away from the app — status: `open`

**Severity:** high · **Where:** `electron/src/renderer/components/DirectorySelector.tsx`, `electron/src/main/main.ts` (no navigation guard)

**What is wrong**

Only the two dropzone `div`s call `preventDefault()` on `dragover`/`drop`. Anywhere else (directory rows, log viewer, footer, or the whole window while the selectors are hidden during a run) Chromium applies its default action for a dropped file or folder: it navigates the window to that `file://` URL. The React app is replaced by a directory listing or the file content, and if a run is in progress its UI is lost (see #3). There is no `will-navigate` handler in the main process to stop it. _Not verified at runtime_; this is the default Chromium/Electron behaviour.

**Fix**

Block the default drop action for the whole document and block navigation in the main process.

**Detailed fix**

Renderer, once in `main.tsx` or in a `useEffect` of `App.tsx`:

```ts
const block = (e: DragEvent) => e.preventDefault();
window.addEventListener("dragover", block);
window.addEventListener("drop", block);
```

The dropzones keep working because their own handlers run first and already call `preventDefault()`.

Main, after creating the window:

```ts
mainWindow.webContents.on("will-navigate", (e) => e.preventDefault());
mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
```

In development `will-navigate` must still allow the Vite URL (compare against `process.env.VITE_DEV_SERVER_URL`).

---

## 5. Directory picker built on `<input webkitdirectory>` is unreliable (and broken on Windows) — status: `open`

**Severity:** high · **Where:** `electron/src/renderer/components/DirectorySelector.tsx:57-72, 84-93`

**What is wrong**

Clicking the dropzone opens a hidden `<input type="file" webkitdirectory>`. That element is meant for uploading the _files inside_ a folder, not for choosing a folder, which causes four separate problems:

1. **Empty folders cannot be selected.** The folder path is derived from the first file. An empty folder gives `files.length === 0`, so nothing happens and the user gets no message. A fresh, empty backup destination is the most common first use of this app.
2. **The wrong folder can be selected.** The code takes `files[0]` and cuts off the file name. If the first entry is in a sub-folder (`picked/sub/a.txt`), the app selects `picked/sub` instead of `picked`. Nothing guarantees that the first entry is a top-level file, and a folder that contains only sub-folders always hits this.
3. **Broken on Windows.** `firstFilePath.lastIndexOf('/')` assumes POSIX separators. On Windows paths use `\`, `lastIndexOf('/')` returns `-1` and `substring(0, -1)` yields an empty string, which is then passed on as the selected directory. Windows is a release target.
4. **Slow on big folders.** Chromium enumerates the complete tree before `change` fires. For the kind of folder people back up (photo libraries, `node_modules`) this means a long freeze and a lot of memory, only to read one path.

The drag-and-drop path (`webkitGetAsEntry` + `getPathForFile` on the dropped item) is correct and has none of these problems.

**Fix**

Replace the hidden input with the native folder dialog (`dialog.showOpenDialog` with `openDirectory`) called through IPC.

**Detailed fix**

`PLAN.md` asked for `<input type="file">`, so this deviates from the letter of the plan; the plan's intent ("select directory manually with native OS dialog") is served better by the real dialog.

Main:

```ts
ipcMain.handle("directory:pick", async (_e, current?: string) => {
  const res = await dialog.showOpenDialog(mainWindow!, {
    defaultPath: current,
    properties: ["openDirectory", "createDirectory"],
  });
  return res.canceled ? null : res.filePaths[0];
});
```

Preload: `pickDirectory: (current?: string) => ipcRenderer.invoke("directory:pick", current)`.

Renderer: `handleDropzoneClick` becomes `const p = await window.electronAPI.pickDirectory(path ?? undefined); if (p) onDrop(p);`. Delete the `<input>`, `handleFileSelect`, the `@ts-ignore` and the `id` built from the label. `createDirectory` also lets macOS users create the destination from the dialog.

This also resolves #12 (the failing type-check is on this `<input>`).

If the input must stay: compute the root as the absolute path of `files[0]` minus its `webkitRelativePath` without the first segment, handle both separators, and show a message for an empty folder. Problems 1 and 4 remain in that variant.

---

## 6. Source/destination overlap is detected only after rclone fails, and only for sync — status: `open`

**Severity:** high · **Where:** `electron/src/main/main.ts:165-190`, `electron/src/renderer/App.tsx:104`

**What is wrong**

The overlap check (same folder, source inside destination, destination inside source) exists, but only as a translation of exit code 7 _after_ rclone was started and failed. Two consequences:

- The Start button is enabled for a pair that can never work, and the user learns about it from an error modal.
- rclone refuses overlapping paths for `sync`, but as far as I know **not for `copy`** (_not verified at runtime_). In copy mode, with the destination inside the source, rclone starts copying the source into its own sub-folder, including whatever is already in that sub-folder. At best that wastes disk space, at worst it nests copies on every run.

**Fix**

Run the overlap check before starting, for both modes, and show the reason next to the Start button instead of starting.

**Detailed fix**

- Move the logic from `main.ts:167-183` into a pure function, e.g. `src/main/pathOverlap.ts`: `getOverlap(source, dest): null | "same" | "source-in-dest" | "dest-in-source"`. Compare `fs.realpathSync` results where the path exists (symlinks, `/tmp` vs `/private/tmp`), and compare case-insensitively on Windows and macOS.
- Expose it as `ipcMain.handle("paths:validate", ...)` and call it from `App.tsx` whenever a directory changes. Disable Start and show an inline warning, e.g. "Destination is inside the source folder".
- Call the same function again at the top of `sync:start` (never trust only the renderer) and report through the normal `sync:end` error path.
- Keep the exit-code-7 translation as a fallback, built on the same function.
- The function is pure, so add unit tests (see #29).

---

## 7. Sync (delete) mode starts without confirmation and without a dry-run preview — status: `open`

**Severity:** high · **Where:** `electron/src/renderer/App.tsx:90-102`, `electron/src/renderer/components/DeleteModeToggle.tsx`

**What is wrong**

The app is aimed at non-technical users (see `README.md`). In sync mode a single click on "Start Sync" permanently deletes everything in the destination that is not in the source. The only protection is a static warning box near the checkbox. The two classic accidents are not guarded at all:

- source and destination picked the wrong way round (old backup → live data),
- an empty or wrong source (unmounted drive showing an empty mount point), which wipes the destination.

The checkbox also stays ticked after a run, so the next pair of folders is synced in delete mode unless the user remembers to untick it.

**Fix**

Ask for explicit confirmation before a sync run, naming the destination, and offer a "Preview (dry run)" that lists what would be deleted.

**Detailed fix**

1. **Confirmation.** In `handleStart`, when `deleteMode` is on, open a modal first: "Files in `<destinationDir>` that do not exist in `<sourceDir>` will be permanently deleted." with buttons "Cancel" (default) and "Delete extras and sync". `ConfirmationModal.tsx` already exists unused and can be reused.
2. **Empty-source guard.** In the main process, before starting sync, `fs.readdirSync(sourceDir).length === 0` → refuse, or require a second explicit confirmation ("Source is empty, this will delete everything in the destination").
3. **Dry run.** Add a "Preview" button that runs the same command with `--dry-run` and shows the log; rclone prints one line per file it would delete or copy. `generateRcloneParams` already supports `--dry-run`, but only through an environment variable (see #8), so this needs a real parameter.
4. Optional safety net: for sync use `--backup-dir <dest>/../.laymansync-trash/<timestamp>` so deleted files are moved, not destroyed. This changes rclone flags, so decide deliberately.
5. Consider resetting `deleteMode` to `false` when a new directory is chosen.

---

## 8. `DRY_RUN` / `BWLIMIT` environment variables silently change behaviour of the shipped app — status: `open`

**Severity:** high · **Where:** `electron/src/tools/generateRcloneParams.ts:93-101` **(touches tools)**

**What is wrong**

`generateRcloneParams` reads `process.env.DRY_RUN` and `process.env.BWLIMIT`. They were added for `cli.sh`, but the same code runs inside the packaged app. If the user's environment happens to define `DRY_RUN` (a common name; on macOS, variables set with `launchctl setenv` or inherited when starting from a terminal reach GUI apps), every run becomes `--dry-run`: rclone copies nothing, exits with 0, and the app shows "Completed Successfully". The user believes a backup exists that does not. `BWLIMIT=10` from `cli.sh` would throttle the app to 10 KiB/s the same way.

These two branches are also the only uncovered lines of that file in the coverage report.

**Fix**

Stop reading the environment inside the library; pass `dryRun` / `bwlimit` as explicit parameters, and let only `cli.ts` map env vars to them.

**Detailed fix**

- Extend `Params` with `dryRun?: boolean; bwlimit?: string;` and replace the two `process.env` checks with these fields.
- In `cli.ts`: `dryRun: !!process.env.DRY_RUN, bwlimit: process.env.BWLIMIT`. `cli.sh` keeps working unchanged.
- `main.ts` passes nothing by default; the dry-run preview of #7 passes `dryRun: true`.
- When a run is a dry run, say so in the UI ("Preview only, nothing was changed").
- Add tests for both flags.
- If `tools` really must not change: in `main.ts`, `delete process.env.DRY_RUN; delete process.env.BWLIMIT;` at startup. That closes the hole but does not enable #7.

---

## 9. Electron security hardening is switched off — status: `open`

**Severity:** high · **Where:** `electron/src/main/main.ts:12-15, 29-34, 81-83, 101-103`, `electron/index.html:8-12`

**What is wrong**

- `no-sandbox`, `disable-gpu-sandbox` and `disable-setuid-sandbox` are appended for **all** platforms and all processes. The comment says "on macOS to prevent crashes", which looks inherited from WebMCompressor.
- `webSecurity: false` turns off the same-origin policy. Nothing in this app loads cross-origin resources, so nothing needs it.
- No Content-Security-Policy.
- `index.html` loads `ace-web-component.js` and points it at a cdnjs URL. The editor is not used by any mounted component (see #23), but the reference is one step away from running remote code in a window with web security off.
- `app:openExternal` passes any string from the renderer to `shell.openExternal`, which can open `file:` URLs and custom protocol handlers, not only web pages.
- `directory:reveal` and `sync:start` accept any payload without validation.
- No `will-navigate` / `setWindowOpenHandler` guard (see #4).

The renderer only shows local content today, so this is not exploitable by itself. It removes every layer of defence for a tool whose job is deleting files, and log lines containing attacker-controlled file names are rendered in that renderer.

**Fix**

Remove the three sandbox switches and `webSecurity: false`, add a CSP, remove the unused remote script, and validate IPC inputs in the main process.

**Detailed fix**

1. Delete `main.ts:12-15`. Set `webPreferences: { preload, contextIsolation: true, nodeIntegration: false, sandbox: true }` and drop `webSecurity: false`. The preload only uses `contextBridge`, `ipcRenderer` and `webUtils`, all available in a sandboxed preload. Test a packaged build on both OSes; if a crash really appears on macOS, limit the switch to that case and write down the reproduction.
2. Add to `index.html`: `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:">`. Vite dev mode needs a looser policy (`connect-src ws://localhost:5173`, inline script for React refresh), so inject it for production builds only.
3. Remove the `<script … ace-web-component.js …>` tag (see #23).
4. `app:openExternal`: allow only what the app needs.
   ```ts
   const ALLOWED = new Set(["https://github.com/stopsopa/LaymanSync", "https://github.com/rclone/rclone"]);
   ipcMain.on("app:openExternal", (_e, url) => { if (ALLOWED.has(url)) shell.openExternal(url); });
   ```
5. `directory:reveal` and `sync:start`: check `typeof === "string"`, `path.isAbsolute`, and that the path is a directory; `deleteMode` must be a boolean.
6. Open DevTools in production only behind an environment flag, not a keyboard shortcut.

---

## 10. `build.dmg.sh` puts the wrong-architecture rclone into one of the DMGs — status: `open`

**Severity:** high · **Where:** `electron/build.dmg.sh:16-24`, `electron/build.dmg.lite.sh:12`, `electron/package.json:29-36, 41-43`

**What is wrong**

`download-bins.sh` deliberately leaves exactly **one** rclone binary in `bin/` (for one OS/arch), and `extraResources: ["bin"]` copies that folder into every package. The `mac` target in `package.json` lists two architectures (`arm64`, `x64`). `build.dmg.sh` calls `download-bins.sh` without arguments (auto-detects the host, e.g. arm64) and then `npx electron-builder --mac` without an arch flag, which builds **both** DMGs. The x64 DMG therefore contains an arm64 rclone and cannot sync on an Intel Mac (and the other way round on an Intel build machine).

CI is not affected: both workflows build one arch per matrix job with `--${{ matrix.arch }}` after downloading the matching binary. `test-win.sh` and `test-closest-to-ci-cd.sh` do it correctly too. Only the two local DMG scripts are wrong.

**Fix**

Pass the detected architecture to electron-builder in the local scripts, or make the packaging config pick the binary per architecture.

**Detailed fix**

Minimal: in `build.dmg.sh` and `build.dmg.lite.sh` detect the arch the same way `test-closest-to-ci-cd.sh` does and run `npx electron-builder --mac "--${ARCH_NAME}" --publish never`.

More robust: make the mismatch impossible in the config.

```json
"extraResources": [{ "from": "bin/${os}/${arch}", "to": "bin/${os}/${arch}" }]
```

with electron-builder's `${os}` (`mac`/`win`) and `${arch}` macros; this needs `download-bins.sh` folder names aligned (`darwin`→`mac`, `win32`→`win`) or a small mapping. electron-builder then fails the build when the binary for the requested arch is missing, instead of shipping the wrong one. `determineBinaryAbsolutePath` keeps working because it searches the `bin` tree for the single file.

Add a sanity step to the scripts: `file bin/**/rclone` and compare with the target arch.

---

## 11. Downloaded rclone binary is not checksum-verified — status: `open`

**Severity:** high · **Where:** `electron/download-bins.sh:98-129`

**What is wrong**

The script downloads the rclone zip from GitHub releases and ships its content inside the installer. The version is pinned (`1.73.0`), but the content is not verified. A corrupted or tampered download would be packaged and distributed to all users, in an app that is already unsigned (see `MACOS_SECURITY.md`, `WINDOWS_SECURITY.md`), so users have no other signal.

**Fix**

Pin the SHA-256 of each of the four zips in the script and fail the build on mismatch.

**Detailed fix**

rclone publishes `SHA256SUMS` next to every release. Because the version is fixed, put the four expected hashes in the script (reviewable in git; changing the version forces updating them):

```bash
case "${OS_MAP}-${ARCH_MAP}" in
  osx-arm64)      SHA256="..." ;;
  osx-amd64)      SHA256="..." ;;
  windows-amd64)  SHA256="..." ;;
  windows-arm64)  SHA256="..." ;;
esac
ACTUAL="$(shasum -a 256 "${ZIP_PATH}" | cut -d ' ' -f 1)"
if [ "${ACTUAL}" != "${SHA256}" ]; then
  echo "${0} error: checksum mismatch for ${ZIP_NAME}: expected ${SHA256}, got ${ACTUAL}"
  exit 1
fi
```

`shasum` exists on macOS and on the Ubuntu runners. While editing: add `--retry 3` to `curl`, CI downloads from GitHub fail occasionally.

---

## 12. Renderer type-check fails with current dependencies; two lockfiles disagree — status: `open`

**Severity:** medium · **Where:** `electron/src/renderer/components/DirectorySelector.tsx:87-89`, `electron/package-lock.json`, `electron/pnpm-lock.yaml`, `electron/pnpm-workspace.yaml`

**What is wrong**

Verified on this machine: `npx tsc -p tsconfig.app.json` fails with

```
src/renderer/components/DirectorySelector.tsx(89,9): error TS2322: … Property 'directory' does not exist on type …
```

Cause: the `// @ts-ignore` above `webkitdirectory="true"` suppresses only the next line. Newer `@types/react` knows `webkitdirectory`, so that line is no longer an error, and the non-standard `directory="true"` on the following line is now reported. `npm run build` starts with `tsc -b`, which includes this project, so the build is expected to fail the same way with these dependencies (I did not run the full build, it rewrites `version.json`).

Why CI still passes: `node_modules` here was installed with **pnpm** (`@types/react` 19.3.3), while CI uses `npm ci` with `package-lock.json` (19.2.9). The repository tracks both `package-lock.json` and `pnpm-lock.yaml`, so "which versions do we build with" depends on the tool. `pnpm-workspace.yaml` also still contains the generated placeholder values (`electron: set this to true or false`), so pnpm's build-script approval is not configured.

**Fix**

Remove the fragile `@ts-ignore` (it disappears with #5) and keep exactly one package manager and one lockfile.

**Detailed fix**

- With #5 the `<input>` is deleted and the error is gone. Without #5: drop the `directory` attribute (Chromium only needs `webkitdirectory`), and replace `@ts-ignore` with nothing, or with `@ts-expect-error` so that an obsolete suppression is reported.
- All scripts and both workflows use npm (`install.sh`, `build.dmg.sh`, `npm ci` in CI). Delete `pnpm-lock.yaml` and `pnpm-workspace.yaml`, reinstall with `npm ci`. If pnpm is preferred, do the opposite everywhere and fill in `allowBuilds` with real booleans.
- Add `"packageManager": "npm@<version>"` to `electron/package.json` so the choice is explicit.

---

## 13. Log pipeline does not scale (one IPC message + full array copy per line, unbounded) — status: `open`

**Severity:** medium · **Where:** `electron/src/main/main.ts:107, 134-137`, `electron/src/renderer/App.tsx:36-38`, `electron/src/renderer/components/LogViewer.tsx:13-25`

**What is wrong**

rclone runs with `-v`, so it prints one line per transferred file, plus one stats line per second. For every line:

- main sends a separate IPC message (`sync:log`),
- the renderer does `setLogs(prev => [...prev, line])`, a full copy of the array, so N lines cost O(N²) copying,
- `LogViewer` rebuilds all 1000-line blocks, re-joins the last block and scrolls.

Progress events are throttled "to prevent UI freezing", but the log, which carries far more traffic, is not. With tens of thousands of small files (the test data in `driveCompression.run.ts` is `node_modules`) the renderer falls behind, the window stutters, and memory grows without limit, because nothing caps `logs` in the renderer or `accumulatedLogs` in main, of which only the last 10 entries are ever used.

**Fix**

Batch log lines in the main process (flush every ~200 ms), append batches in the renderer, cap what is kept in memory, and keep only a small ring buffer in main.

**Detailed fix**

Main:

```ts
let buf: string[] = [];
const flush = () => { if (buf.length) { send("sync:log", buf); buf = []; } };
const timer = setInterval(flush, 200);
// log: (line) => { buf.push(line); tail.push(line); if (tail.length > 200) tail.shift(); }
// in end(): clearInterval(timer); flush();   // flush BEFORE sending sync:end
```

Renderer: `onSyncLog((lines: string[]) => setLogs(prev => { const next = prev.concat(lines); return next.length > MAX ? next.slice(-MAX) : next; }))` with `MAX` around 20 000, and a "showing last N lines" note in the header. Keep a separate total counter for the header.

`LogViewer`: wrap the block `<pre>` in a `React.memo` component with a stable key (absolute block number) so finished blocks are not re-rendered. For an unlimited log, write the full log to a file under `app.getPath("logs")` and add a "Open full log" button.

---

## 14. Log viewer forces scroll to bottom, user cannot read earlier lines during a run — status: `open`

**Severity:** medium · **Where:** `electron/src/renderer/components/LogViewer.tsx:13-16`

**What is wrong**

Every change of `logs` calls `scrollIntoView` on the end marker. During a run a new line arrives at least once per second (the stats line), so when the user scrolls up to read an error, the view jumps back to the bottom immediately. Reading the log while the operation runs is not possible.

**Fix**

Follow the tail only while the user is already at the bottom.

**Detailed fix**

```tsx
const boxRef = useRef<HTMLDivElement>(null);
const stick = useRef(true);
const onScroll = () => {
  const el = boxRef.current!;
  stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
};
useEffect(() => {
  if (stick.current && boxRef.current) boxRef.current.scrollTop = boxRef.current.scrollHeight;
}, [logs]);
// <div className="log-content" ref={boxRef} onScroll={onScroll}>
```

Setting `scrollTop` on the container is also safer than `scrollIntoView`, which may scroll outer containers. Optionally show a "Jump to latest" button while `stick.current` is false, and add a "Copy log" button, useful for bug reports.

---

## 15. Per-second stats lines flood the log and the "Recent Logs" of the error modal — status: `open`

**Severity:** medium · **Where:** `electron/src/main/main.ts:134-137, 192-195`, `electron/src/tools/driveCompression.ts:63-68`

**What is wrong**

The flags `-P --stats=1s --stats-one-line` make rclone print a line like `299 MiB / 662 MiB, 45%, 1.2 MiB/s, ETA 5m` every second. `driveCompression` forwards every non-empty line to `log`, including these. So:

- the log viewer gets one extra line per second that only repeats what the progress bar shows; on a long run they bury the lines about files,
- the error modal appends `accumulatedLogs.slice(-10)` as "Recent Logs". After any run longer than a few seconds these ten lines are mostly stats lines, and the actual `ERROR :` line that explains the failure is not among them.

**Fix**

Do not send stats lines to the log viewer, and build the error context from `ERROR`/`NOTICE`/`Failed` lines instead of the last ten lines.

**Detailed fix**

- In the `log` callback in `main.ts`, classify the line with the same pattern the parser uses (export it from `tools`, or duplicate the regex in main if `tools` stays frozen): stats lines are skipped for `sync:log`.
- Keep a separate small buffer `errorLines` (max ~50) of lines matching `/\b(ERROR|CRITICAL|NOTICE)\b|Failed to/`. In the catch block use `errorLines.slice(-10)`, and fall back to the last non-stats lines only when it is empty.
- Title the section "Errors reported by rclone".

_Not verified at runtime:_ whether `-P` output arrives with terminal control sequences in front of the line when stdout is a pipe. If it does, strip ANSI sequences before matching and before display.

---

## 16. Failed run is shown as "100%"; error dismissal does not reset the block as PLAN requires — status: `open`

**Severity:** medium · **Where:** `electron/src/renderer/components/SyncProgress.tsx:95-142`, `electron/src/renderer/App.tsx:160-168`

**What is wrong**

- When a run fails, the completion view draws the bar at `width: 100%` with the text "100%" and a stat "Progress: 100%", only in red. A run that died at 12% reads as "everything was processed, with an error".
- `PLAN.md` ("final touch"): _"once user dismiss that modal then reset progress bar back to initial state"_. Closing the modal only hides it (`setShowStatusModal(false)`); the red bar stays until a directory is changed or a new run starts.
- The stats under the bar are rendered only `{progress && …}`. If the run ends before the first progress event (nothing to copy, tiny folder, immediate failure) the duration is not shown in the block at all, although `completionDuration` is available.
- Minor: the success message depends on `deleteMode` through the effect dependency array, which re-subscribes all three IPC listeners on every toggle of the checkbox. It works because the toggle is disabled during a run, but it is fragile.

**Fix**

Show the last real percentage on failure, reset the block when the error modal is closed, and render the duration independently of `progress`.

**Detailed fix**

- `SyncProgress`: for `completionStatus === 'error'` use `progressPercent` (the last value) for width and text, and label it "Stopped at 12%". Keep 100% for success only.
- `App.tsx`: `onClose={() => { setShowStatusModal(false); if (completionStatus === 'error') resetProgress(); }}` where `resetProgress` clears `progress`, `completionStatus`, `completionMessage`, `completionDuration` but **keeps the logs**, so the user can still read why it failed. (`PLAN.md` asks for log cleanup on the next interaction, which `resetState` already does.)
- Render "Total Duration" from `completionDuration` outside the `progress &&` condition.
- Remember the mode of the running operation in a `useRef` set in `handleStart`, and subscribe to the IPC events once (`[]` dependencies).

---

## 17. Elapsed time freezes between percent changes; ETA is a crude extrapolation — status: `open`

**Severity:** medium · **Where:** `electron/src/tools/driveCompression.ts:73-101` **(touches tools)**, `electron/src/renderer/components/SyncProgress.tsx:70-91`

**What is wrong**

- `progressEvent` fires only when the integer percentage changes. "Time Elapsed" is part of that event, so with large files or slow drives the clock stands still for minutes, and before the first percent no stats are shown at all. The spinner turns, but a frozen clock looks like a hung app, which the plan explicitly wanted to avoid.
- ETA is computed as `elapsed / percent * 100`. rclone's total grows while it is still listing the source, so the percentage can go _down_ and the estimate jumps. The elapsed time also includes the listing/checking phase. rclone prints its own ETA and speed in the same stats line, based on the recent transfer rate, and the app ignores them.
- `README.md` advertises "progress bars, speeds, and ETA", but no speed is shown.
- Runs that only check or delete (everything already in sync) stay at 0% and then jump to done.

**Fix**

Tick the elapsed time in the renderer with its own timer, and take speed and ETA from rclone's stats line.

**Detailed fix**

Without touching `tools`:

- In `App.tsx` store `startedAt = Date.now()` in `handleStart`; in `SyncProgress` run a 1 s `setInterval` while `isProcessing` and render elapsed time from it. Show "Preparing… / checking files" while no progress event has arrived.

With a change in `tools`:

- Extend the regex to capture the transferred/total sizes, speed and ETA: `…, 45%, 1.234 MiB/s, ETA 5m12s`. Add `speedHuman`, `etaHuman`, `transferredHuman`, `totalHuman` to `ProgressData`.
- Emit on every stats line (once per second is cheap; main already throttles) instead of only on percent change.
- Show speed and rclone's ETA in the stats row; drop "Estimated Total" or derive it from elapsed + ETA.

---

## 18. Only exit code 7 is explained; other rclone exit codes and signals are raw — status: `open`

**Severity:** medium · **Where:** `electron/src/main/main.ts:165-190`, `electron/src/tools/driveCompression.ts:121-126`

**What is wrong**

`PLAN.md` asked to make exit code 7 readable, and that is done. Every other failure reaches the user as "Process exited with code N". rclone documents its exit codes, and the frequent ones for this app are not 7: `1` (usage/syntax), `2` (uncategorised error), `3` (directory not found), `4` (file not found), `5` (temporary error, retry may help), `6` (less serious errors, e.g. some files could not be copied), `8` (transfer limit). If the process is killed, `code` is `null` and the message is "Process exited with code null".

Code 6 matters most: the run mostly worked, a few files failed (locked, permission denied), and the user needs to know which files, not a number.

The fallback text for code 7 without overlap ("usually indicates a fatal system error or an issue with the paths") is also vague; typical real causes are a full disk or an unreadable source.

**Fix**

Map all documented exit codes to short human messages and handle the signal case.

**Detailed fix**

```ts
const RCLONE_EXIT: Record<number, string> = {
  1: "Internal error: rclone was called with wrong parameters.",
  2: "The operation failed. See the errors below.",
  3: "A folder was not found. Check that both folders still exist (is the drive connected?).",
  4: "A file was not found during the operation.",
  5: "A temporary error occurred. Running it again may succeed.",
  6: "Finished, but some files could not be transferred. See the errors below.",
  7: "Fatal error. Common causes: disk full, drive disconnected, no permission to read or write.",
  8: "Transfer limit reached.",
};
```

- Parse the code with a regex (`/exited with code (\d+)/`) instead of `includes("exited with code 7")`, which also matches 70–79.
- Better **(touches tools)**: let `end` deliver `{ code, signal }` in addition to the string, so main does not parse text. `child.on("close", (code, signal) => …)`; with `signal` set report "Stopped" / "Cancelled" (ties into #2).
- Append the filtered error lines from #15 below the message.
- Keep the table in its own module with a unit test.

---

## 19. Output decoding can corrupt non-ASCII file names; `end` can be called twice — status: `open`

**Severity:** medium · **Where:** `electron/src/tools/driveCompression.ts:52-54, 109-128` **(touches tools)**

**What is wrong**

- `data.toString()` is called per chunk. A multi-byte UTF-8 character (accents, Polish letters, CJK, emoji in file names) that is split across two chunks is decoded as two broken halves, so `�` appears in log lines. With `-v` every file name passes through here, so on large runs this happens regularly.
- When `spawn` fails (binary missing or not executable), Node emits `error` and then usually `close` as well. Both handlers call `end(...)`, so the callback runs twice. `main.ts` survives this only because a promise can be settled once; any other caller, or the success branch after refactoring, would report twice.
- The leftover of stdout is logged as-is on close, the leftover of stderr with a `[stderr] ` prefix. That is inconsistent, and the stdout leftover is not passed through the progress parser.

**Fix**

Let Node decode the streams (`setEncoding("utf8")`) and guard `end` so it runs once.

**Detailed fix**

```ts
child.stdout.setEncoding("utf8");
child.stderr.setEncoding("utf8");
// handleData(data: string, …) -> no toString()

let finished = false;
const finish = (error: string | null) => {
  if (finished) return;
  finished = true;
  end(error, timeHumanReadable(Date.now() - startTime));
  resolve();
};
child.on("error", (err) => finish(err.message));
child.on("close", (code, signal) => { /* flush remainders through the same line handler */ finish(code === 0 ? null : …); });
```

`setEncoding` uses a `StringDecoder` internally, which keeps incomplete characters until the next chunk. Also pass `windowsHide: true` to `spawn` so no console window flashes on Windows.

---

## 20. Progress throttle drops the last update instead of flushing it — status: `open`

**Severity:** low · **Where:** `electron/src/main/main.ts:124-142`

**What is wrong**

The throttle sends an event only if 300 ms have passed since the previous one and otherwise drops it; there is no trailing send. At the end the code intends to "send final progress update if there's one pending", but the condition is `Date.now() - lastProgressSent >= THROTTLE_MS`, which is false exactly when an update was suppressed a moment ago, and it does not track whether `lastProgressData` was already sent. So the last update is lost when it matters, and re-sent when it does not. Today rclone reports once per second, so the throttle rarely triggers; it becomes real with #17.

**Fix**

Track a `pending` flag and flush it unconditionally in `end` (or use a trailing timer).

**Detailed fix**

```ts
let pending: ProgressData | null = null;
progressEvent: (data) => {
  const now = Date.now();
  if (now - lastProgressSent >= THROTTLE_MS) { send("sync:progress", data); lastProgressSent = now; pending = null; }
  else pending = data;
},
end: (...) => { if (pending) send("sync:progress", pending); ... }
```

Type `lastProgressData`/`pending` as `ProgressData` instead of `any` (see #24).

---

## 21. "Show in Finder" reveals the parent folder; label is macOS-only — status: `open`

**Severity:** low · **Where:** `electron/src/main/main.ts:81-83`, `electron/src/renderer/components/DirectoryDisplay.tsx:29, 42`

**What is wrong**

- `shell.showItemInFolder(dir)` opens the **parent** folder with `dir` highlighted. `PLAN.md` says the button "will open finder on that directory". To check what is in the destination the user has to double-click once more.
- If the destination does not exist yet (allowed, rclone creates it), the button does nothing and gives no feedback.
- The label is always "Show in Finder"; on Windows it should be "Show in Explorer".

**Fix**

Use `shell.openPath(dir)`, fall back to the nearest existing parent, and choose the label by platform.

**Detailed fix**

```ts
ipcMain.handle("directory:reveal", async (_e, dirPath: string) => {
  if (fs.existsSync(dirPath)) return shell.openPath(dirPath); // resolves to "" on success, error text otherwise
  shell.showItemInFolder(path.dirname(dirPath));
  return "Folder does not exist yet";
});
```

Expose `platform: process.platform` from the preload and render `platform === "darwin" ? "Show in Finder" : "Show in Explorer"`. A neutral label such as "Open folder" avoids the switch.

---

## 22. rclone version is read through a shell string; `bins.ts` is dead code — status: `open`

**Severity:** low · **Where:** `electron/src/main/main.ts:86-98`, `electron/src/main/bins.ts`

**What is wrong**

- `execAsync(\`"${rclonePath}" version\`)` builds a shell command by string interpolation. An install path containing `"`, `$` or a backtick breaks the quoting (on Windows the user profile path is under the user's control). No shell is needed here.
- `src/main/bins.ts` exports `getRclonePath()` and nothing imports it. `main.ts` calls `determineBinaryAbsolutePath()` directly, so there are two "how do I find rclone" code paths, one of them unused.
- The handler returns the strings `"unknown"` / `"not found"`, which the footer shows as `rclone: not found` styled as a normal link. A missing binary means the app cannot work at all and deserves a visible error.

**Fix**

Use `execFile` with an argument array, delete `bins.ts`, and surface a missing binary clearly.

**Detailed fix**

```ts
import { execFile } from "node:child_process";
const execFileAsync = promisify(execFile);
const { stdout } = await execFileAsync(determineBinaryAbsolutePath(), ["version"], { windowsHide: true });
```

Return `{ ok: true, version } | { ok: false, error }`. When `ok` is false, disable Start and show a banner "Bundled rclone was not found, please reinstall the app". Delete `src/main/bins.ts`.

---

## 23. WebMCompressor leftovers are still in the repo and in the shipped app — status: `open`

**Severity:** medium · **Where:** listed below

**What is wrong**

The app was remodelled from WebMCompressor and a lot of the old project is still present. Some of it is only noise, some of it ships to users:

Shipped or affecting the product:

- `electron/package.json` `dependencies`: `@ffmpeg/ffmpeg`, `@ffmpeg/util`. Nothing imports them. As runtime dependencies electron-builder packs them into the app.
- `electron/package.json` `build.files` includes `setup.json` (video scaling settings); both workflows also upload it as part of the build artifact.
- `electron/package.json` `mac.category`: `public.app-category.video`. Should be `public.app-category.utilities`.
- `electron/index.html`: `<script type="module" src="/ace-web-component.js" data-main-ace="https://cdnjs…">`, plus `electron/public/ace-web-component.js` (867 lines) copied into `dist`. Only the unused `CommandModal` uses `<ace-editor>`.

Dead source:

- Components not imported anywhere: `CommandModal`, `ConfirmationModal`, `DropZone`, `EditModal`, `FileList`, `GlobalSettings`, `RejectionModal`, `SettingsForm` (several are "stub to prevent compilation errors"), with their CSS (`FileList.css` alone is 574 lines).
- `src/renderer/columnWidths.ts`, `src/renderer/types/index.ts` (`VideoFile`, `FFmpegProgress`, …).
- `src/main/types.d.ts` (module declarations for `ffprobe-static`, `ffmpeg-static`).
- `electron/Gemini_Generated_Image_uz0gi6uz0gi6uz0g.png` is tracked; it looks like the source of the icon.
- Naming: the core function is still called `driveCompression`, although it runs rclone.

**Fix**

Delete the unused files and dependencies, remove `setup.json` and the ace script from the build, fix the app category.

**Detailed fix**

1. `npm uninstall @ffmpeg/ffmpeg @ffmpeg/util` in `electron/`.
2. Delete the eight components and their CSS (keep `ConfirmationModal` if #7 reuses it), `columnWidths.ts`, `types/index.ts`, `src/main/types.d.ts`, `public/ace-web-component.js`, `setup.json`.
3. Remove the ace `<script>` from `index.html`; remove `setup.json` from `build.files` and from the `path:` lists in `pipeline.yml` and `release.yml`.
4. Set `"category": "public.app-category.utilities"`.
5. Move the icon source image out of `electron/` (e.g. `assets/`) or delete it.
6. Afterwards run `npm run build` and `npx eslint .`; `noUnusedLocals` and the bundler report anything that was still referenced.
7. Optional rename **(touches tools)**: `driveCompression` → `runRclone`. Purely cosmetic, do it together with other `tools` changes or not at all.

---

## 24. Types are duplicated and `any` is used across the IPC boundary; lint fails, not in CI — status: `open`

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

---

## 25. Electron code is compiled three times into the same output folder — status: `open`

**Severity:** low · **Where:** `electron/package.json:15, 18`, `electron/tsconfig.json`, `electron/tsconfig.electron.json`, `electron/tsconfig.main.json`, `electron/tsconfig.preload.json`

**What is wrong**

`npm run build` runs `tsc -b && vite build && tsc -p tsconfig.main.json && tsc -p tsconfig.preload.json`.

- `tsc -b` builds the references of `tsconfig.json`, including `tsconfig.electron.json`, which emits main, tools **and preload** to `dist-electron` as ES modules (`NodeNext`).
- `tsc -p tsconfig.main.json` emits main and tools again, identically.
- `tsc -p tsconfig.preload.json` emits the preload again as CommonJS and overwrites the ESM file from step one.

The result is right only because of the order of the commands. If the last step is skipped, or the order changes, `dist-electron/preload/preload.js` is an ES module, which a preload script cannot be under that file name, and the window comes up without `electronAPI`. `tsconfig.electron.tsbuildinfo` is also written next to the sources.

**Fix**

Give each output exactly one compile step.

**Detailed fix**

Simplest: remove `{ "path": "./tsconfig.electron.json" }` from the references in `tsconfig.json`, so `tsc -b` only type-checks the renderer and `vite.config.ts` (both `noEmit`). Main and preload keep their own `tsc -p` steps. Add `"exclude": ["src/preload/**/*"]`-style separation so no config covers files of another one.

Also consider emitting the preload as `preload.cjs` (and pointing `webPreferences.preload` to it). With `"type": "module"` in `package.json`, the extension then states the module format explicitly instead of relying on Electron's special handling of preload scripts.

In `electron:dev` the main process is compiled once at start; changes to `src/main` need a manual restart. A `tsc -w` in `concurrently` plus `electronmon`/`nodemon` would fix that, optional.

---

## 26. `version.json` is tracked in git but rewritten by every build — status: `open`

**Severity:** low · **Where:** `electron/scripts/generate-version.js`, `electron/src/renderer/version.json`, `electron/package.json:14, 18`

**What is wrong**

`src/renderer/version.json` is committed, and `generate-version.js` rewrites it with the current timestamp on every `npm run dev` and `npm run build`. Every local build makes the working tree dirty, and the file ends up in unrelated commits.

**Fix**

Do not track the generated file, or drop the file and inject the values through Vite.

**Detailed fix**

Preferred, no generated file at all, in `vite.config.ts`:

```ts
import pkg from "./package.json" with { type: "json" };
export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
  …
});
```

Declare both constants in `vite-env.d.ts`, use them in `Footer.tsx`, delete `scripts/generate-version.js` and the `node scripts/generate-version.js &&` prefixes. The release workflow already sets the `package.json` version before building, so the footer still shows the release version.

Alternative: `git rm --cached electron/src/renderer/version.json` and add it to `electron/.gitignore`.

---

## 27. `timeHumanReadable` can print `60.0s` — status: `open`

**Severity:** low · **Where:** `electron/src/tools/timeHumanReadable.ts:18-24` **(touches tools)**

**What is wrong**

Seconds are formatted with `s.toFixed(1)` after minutes were split off. Values between `x:59.95` and `x:59.999` round up to `60.0`, giving `60.0s` instead of `1m 0s`, or `1m 60.0s` instead of `2m 0s`. Example: `timeHumanReadable(59960)` → `"60.0s"`. For long durations the decimal is also noise (`1h 5m 30.4s`).

**Fix**

Round to the display precision first, then split into hours, minutes and seconds.

**Detailed fix**

```ts
export function timeHumanReadable(ms: number) {
  const tenths = Math.round(ms / 100); // work in 0.1 s units
  const h = Math.floor(tenths / 36000);
  const m = Math.floor((tenths % 36000) / 600);
  const sTenths = tenths % 600;
  const s = sTenths % 10 === 0 ? String(sTenths / 10) : (sTenths / 10).toFixed(1);
  …
}
```

Add test cases `59960 → "1m 0s"` and `119970 → "2m 0s"`; existing tests keep passing. Optionally drop the decimal once the duration is over a minute.

---

## 28. "contains a colon → remote" heuristic skips validation for every Windows path — status: `open`

**Severity:** low · **Where:** `electron/src/tools/generateRcloneParams.ts:46-50` **(touches tools)**

**What is wrong**

`processPath` treats any path containing `:` as an rclone remote and returns it without resolving or validating. Every absolute Windows path (`C:\Users\…`) contains a colon, so on Windows the checks "source exists", "is a directory" and "destination is not a file" never run, and the friendly messages are replaced by a raw rclone exit code. The GUI never produces remote paths; the heuristic exists only for the CLI experiment.

`--fast-list` in the flag list has no effect for local-to-local copies; harmless.

**Fix**

Recognise Windows drive paths as local before applying the remote heuristic.

**Detailed fix**

```ts
const isWindowsAbs = /^[a-zA-Z]:[\\/]/.test(p) || p.startsWith("\\\\");
if (!isWindowsAbs && !path.isAbsolute(p) && p.includes(":")) return p; // remote
```

Add tests with `C:\\data` and `\\\\server\\share`. Path existence checks in those tests need mocking or `process.platform` guards. Alternatively validate in `main.ts` before calling the tool (the checks of #6 and #9 already do `fs.statSync`).

---

## 29. The progress parser and the main-process logic have no tests — status: `open`

**Severity:** medium · **Where:** `electron/src/tools/driveCompression.ts:52-104`, `electron/src/main/main.ts`

**What is wrong**

The tested modules are the simple ones (`escapeFilePath`, `timeHumanReadable`, `generateRcloneParams`, `determineBinaryAbsolutePath`). The code most likely to break is untested:

- the line splitter and the progress regex in `driveCompression.ts`. The regex `/^\d*.\d* [^\s]+ \/ \d*.\d* [^\s]+, (\d+)%, \d+.*$/` uses unescaped dots (any character) and is tied to rclone's exact output format, which is pinned only by the version in `download-bins.sh`. An rclone upgrade that changes the stats format would silently stop all progress reporting, with the tests still green.
- overlap detection, exit-code mapping, throttling and the error path in `main.ts` (bug #1 would have been caught by a single test).

Small related points: the comment in `timeHumanReadable.test.ts` shows a wrong path (`electron/tools/…`), and `determineBinaryAbsolutePath.test.ts` imports `before` without using it.

**Fix**

Extract the pure parts into functions and unit-test them with real rclone output samples.

**Detailed fix**

- **(touches tools)** Extract `parseStatsLine(line): { percent, transferred, total, speed, eta } | null` and a `createLineSplitter()` from `driveCompression.ts`. Test with captured lines: MiB/GiB/B units, `0 B / 0 B, -, 0 B/s, ETA -`, lines with the `-v` timestamp prefix, chunks cut in the middle of a line and in the middle of a multi-byte character (#19).
- Capture a real `stdout.log` with `driveCompression.run.ts` for the pinned version and keep it as a fixture; re-capture when the rclone version is bumped.
- Extract from `main.ts`: `getOverlap()` (#6), `explainExitCode()` (#18), the throttle (#20). They need no Electron and run with the existing `ts.sh --test` setup.
- Optional: an integration test that runs `driveCompression` against a fake "rclone" (a small node script printing sample output and exiting with a chosen code), covering success, non-zero exit, spawn failure and the pre-spawn throw of #1.

---

## 30. App lifecycle details: single instance, dead `activate` handler, window size, icon path — status: `open`

**Severity:** low · **Where:** `electron/src/main/main.ts:19-76`

**What is wrong**

- No single-instance lock. Starting the app twice gives two independent windows, each able to run rclone on the same folders.
- `window-all-closed` always quits, so the `activate` handler (re-create the window on dock click) can never run. One of the two is dead code.
- `PLAN.md`: production window 1100x800, development "main usable width 1100px". Code: 1150x850 and 1750 in dev. If intentional, update the plan.
- No `minWidth`/`minHeight`; the layout can be squeezed until the two selector columns and the stats row break.
- `iconPath` is `dist/icon.png` inside the app path. In development that file exists only after a production build has been run once.
- `createWindow` is `async` without awaiting anything, and `mainWindow` is never set back to `null` on `closed`.

**Fix**

Add the single-instance lock, remove the unreachable handler, set minimum window size, point the dev icon to `public/icon.png`.

**Detailed fix**

```ts
if (!app.requestSingleInstanceLock()) app.quit();
app.on("second-instance", () => { if (mainWindow) { if (mainWindow.isMinimized()) mainWindow.restore(); mainWindow.focus(); } });
```

- Delete the `activate` handler (the README says the app is "launched, used, and then closed", so quitting on close is the right behaviour).
- `new BrowserWindow({ width: 1100, height: 800, minWidth: 900, minHeight: 600, … })`; in dev add the DevTools width, or open DevTools detached (`openDevTools({ mode: "detach" })`) and keep one size.
- `const iconPath = path.join(appPath, isDev ? "public/icon.png" : "dist/icon.png")`.
- `mainWindow.on("closed", () => { mainWindow = null; })`.

---

## 31. Small UX / accessibility gaps in dropzone and modal — status: `open`

**Severity:** low · **Where:** `electron/src/renderer/components/DirectorySelector.tsx`, `StatusModal.tsx`, `DirectoryDisplay.tsx`

**What is wrong**

- Dropping a **file** (not a folder), or several items, is silently ignored. The user gets no hint why nothing happened.
- The dropzone is a `div` with `onClick`: not reachable with Tab, no Enter/Space activation, no role.
- `<label className="directory-label">` is not connected to any control, and the input id is built from the label text and contains a space (`file-input-source directory`).
- `StatusModal`: no Escape key handling, focus is not moved into the modal and not trapped, no `role="dialog"` / `aria-modal`. A long error message with ten log lines can exceed the window height; check that `.message-container` scrolls.
- `DirectoryDisplay` renders nothing until a folder is chosen, so the layout jumps when the first folder is selected. `PLAN.md` describes the two rows as a permanent section.
- A second folder cannot be cleared; it can only be replaced.

**Fix**

Give feedback on invalid drops, make the dropzone a real button, add keyboard handling to the modal, and always render both directory rows.

**Detailed fix**

- `handleDrop`: when no directory entry is found, set a short inline error in the dropzone ("Please drop a folder, not a file") and clear it on the next drag.
- Render the dropzone as `<button type="button" className="dropzone" aria-label={\`Choose ${label}\`}>`; with #5 the hidden input and the id disappear.
- `StatusModal`: `useEffect` adding a `keydown` listener for Escape, `autoFocus` on the Close button, `role="dialog" aria-modal="true" aria-labelledby`. Or use the native `<dialog>` element with `showModal()`, which provides focus trap and Escape for free.
- `DirectoryDisplay`: always render both rows, with a muted "not selected" placeholder and the button disabled.

---

## 32. Shell scripts continue after failures; stale docs and comments — status: `open`

**Severity:** low · **Where:** `electron/*.sh`, `ts.sh`, `PLAN.md`, `README.md`

**What is wrong**

Scripts:

- `build.dmg.sh`, `build.dmg.lite.sh`, `run.sh`, `compile.sh`, `dev.sh`, `install.sh` have no `set -e`. In `build.dmg.sh`, a failed `npm ci`, download or compile does not stop the script, and electron-builder then packages whatever is left from before. `run.sh` starts Electron with a stale `dist-electron` when `compile.sh` fails.
- `ts.sh` uses unquoted `${@}` and `file://${DIR}/…`: arguments or a checkout path containing spaces are split into several words. The sibling folder of this repo in `PLAN.md` ("untitled folder 2") shows spaces are realistic.
- `test-closest-to-ci-cd.sh` ends with comments about `WebMCompressor.app`, `ffprobe` and `ffmpeg`.
- `build.dmg.lite.sh` says "Packaging DMG" but uses `--dir`, which produces only the unpacked `.app`.

Docs:

- `PLAN.md` is titled "WebM Compressor - Development Plan" and still lists "ffmpeg embedded in the app".
- `README.md` promises "progress bars, speeds, and ETA"; no speed is shown (see #17).
- `.github/workflows` comments were not checked for the same leftovers in detail.

**Fix**

Add `set -e` (and `-o pipefail` where pipes are used) to the build/run scripts, quote arguments in `ts.sh`, and correct the stale text.

**Detailed fix**

- First lines of each script after computing `DIR`: `set -e`. In `ts.sh` it is already there; change to `"${@}"` and `--import "file://${DIR}/node-suppress-warning.js"`, `--experimental-loader="${DIR}/ts-resolver.js"` is already quoted.
- Note for `ts.sh`: `[[ "${@}" == *"--test"* ]]` should stay as a string test; use `"${*}"` there to make the intent explicit.
- Update the trailing comments of `test-closest-to-ci-cd.sh` to `LaymanSync.app` and `bin/darwin/<arch>/rclone`.
- `PLAN.md`: rename the title, delete the ffmpeg line. `README.md`: remove "speeds" or implement #17.

---

## 33. Nice to have: swap button, remembered folders, final transfer summary — status: `open`

**Severity:** low (feature) · **Where:** renderer / main

**What could be better**

Not defects, but small additions that fit the "one folder to one external drive, repeated periodically" use case from the README:

- **Remember the last pair.** The typical user syncs the same two folders every time and has to pick both again on every start.
- **Swap source/destination** button. Picking the two sides the wrong way round is the most dangerous mistake in sync mode (#7); a visible direction arrow and a swap button make the direction explicit.
- **Final summary.** `PLAN.md` asks for "final information of success or failure with final stats". Today only the duration is shown. rclone prints totals at the end (transferred size, number of files, checks, deletes, errors).
- **Free space check** before copying to an external drive.

**Fix**

Store the last used directories and mode-independent settings in a small JSON file, add a swap button, and parse rclone's final statistics for the completion view.

**Detailed fix**

- Persistence: `path.join(app.getPath("userData"), "state.json")` with `{ sourceDir, destinationDir }`, written on successful start, read through `ipcMain.handle("state:get")` on mount. Do **not** persist `deleteMode`; it should always start unchecked.
- Swap: a button between the two rows of `DirectoryDisplay`, disabled while processing; it calls `resetState()` and exchanges the two values.
- Summary: at the end of a run rclone logs a block with `Transferred:`, `Checks:`, `Deleted:`, `Errors:`, `Elapsed time:`. Parse these lines in main (same place as the error-line buffer of #15) and send them in `sync:end` as `summary`; render them in `SyncProgress` and in the success modal. Alternative with less parsing: add `--use-json-log --stats-log-level NOTICE` and read structured stats, which changes the flags in `tools` and the progress regex, so only together with #17/#29.
- Free space: `fs.statfs(destinationDir)` (Node 18.15+) compared with the source size is expensive to compute exactly; a simpler version only warns when the destination volume has very little space left.
