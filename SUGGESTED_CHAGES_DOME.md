# LaymanSync – suggested changes: done

Items from [SUGGESTED_CHANGES.md](SUGGESTED_CHANGES.md) that have been implemented. Numbers are the same as in that file.

| #   | Suggestion                                                               | Area | Severity | Status |
| --- | ------------------------------------------------------------------------ | ---- | -------- | ------ |
| 1   | UI stuck forever in "processing" when the run fails before rclone starts | main | critical | solved |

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

