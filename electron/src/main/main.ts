import { app, BrowserWindow, ipcMain, shell, dialog } from "electron";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { execFile } from "child_process";
import { promisify } from "util";
import { determineBinaryAbsolutePath } from "../tools/determineBinaryAbsolutePath.js";
import { preflight, type PreflightEntry } from "./preflight.js";
import { humanizeError } from "./humanizeError.js";
import type { ProgressData } from "../tools/commonTypes.js";
import type { SyncStartOptions } from "../shared/electronApi.js";

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// SC-13: the sandbox of Chromium is ON (the three "no-sandbox" switches which were here are gone).
// If a crash at the start comes back on some system, add back only the one switch which fixes it,
// with a comment naming the crash.

// The only sites the app opens in the browser of the system (links in the footer)
const EXTERNAL_HOSTS = ["github.com", "rclone.org"];

let mainWindow: BrowserWindow | null = null;

async function createWindow() {
  const isDev = !!process.env.VITE_DEV_SERVER_URL;

  const appPath = app.getAppPath();
  const iconPath = path.join(appPath, "dist/icon.png");

  mainWindow = new BrowserWindow({
    width: isDev ? 1750 : 1150,
    height: 850,
    icon: iconPath,
    webPreferences: {
      preload: path.join(__dirname, "../preload/preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
    title: "LaymanSyncBulk",
  });

  // Closing the window (also Cmd+Q) while rclone is running: ask first. "Keep running" cancels the closing.
  mainWindow.on("close", (e) => {
    if (!currentJob || !mainWindow) return;
    const answer = dialog.showMessageBoxSync(mainWindow, {
      type: "warning",
      title: "LaymanSyncBulk",
      message: "A sync is running. Stop it and quit?",
      detail: "The entry which is running now will be stopped in the middle, the entries after it will not be started.",
      buttons: ["Stop and quit", "Keep running"],
      defaultId: 1,
      cancelId: 1,
    });
    if (answer === 1) {
      e.preventDefault();
    } else {
      stopCurrentJob(false);
    }
  });

  if (process.platform === "darwin" && app.dock) {
    try {
      app.dock.setIcon(iconPath);
    } catch (e) {
      console.warn("Failed to set dock icon:", e);
    }
  }

  // The window shows only the application: no new windows, no navigation to anything else
  // (a link, a dropped file, a script trying location = ...)
  const htmlPath = path.join(appPath, "dist/index.html");
  const isOwnUrl = (url: string) => {
    try {
      if (isDev) return url.startsWith(process.env.VITE_DEV_SERVER_URL!);
      const parsed = new URL(url);
      return parsed.protocol === "file:" && path.resolve(fileURLToPath(parsed)) === path.resolve(htmlPath);
    } catch {
      return false;
    }
  };
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!isOwnUrl(url)) {
      console.warn(`[Main] navigation refused: ${url}`);
      event.preventDefault();
    }
  });

  // Load Vite dev server in development or built files in production
  if (isDev) {
    console.log(`[Main] Loading Dev URL: ${process.env.VITE_DEV_SERVER_URL}`);
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL!);
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadFile(htmlPath).catch((err) => {
      console.error(`[Main] Failed to load index.html:`, err);
    });

    // Allow opening DevTools in production with a shortcut for debugging if needed
    mainWindow.webContents.on("before-input-event", (_event, input) => {
      if ((input.control || input.meta) && input.shift && input.key.toLowerCase() === "i") {
        mainWindow?.webContents.openDevTools();
      }
    });
  }
}

// One instance only: two of them could run two batches over the same folders at the same time.
// The lock belongs to the userData directory, so the end to end tests (their own userData) are not blocked by the app.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.whenReady().then(createWindow);
}

app.on("window-all-closed", () => {
  app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

// IPC Handlers

// Reveal directory in Finder/Explorer
// openPath: opens the directory itself. (showItemInFolder opened its parent with the directory selected)
ipcMain.on("directory:reveal", (_event, dirPath: string) => {
  if (typeof dirPath !== "string" || !dirPath) return;
  shell.openPath(dirPath).then((error) => {
    if (error) console.error(`Failed to open ${dirPath}: ${error}`);
  });
});

// Select directory using native dialog
ipcMain.handle("dialog:openDirectory", async () => {
  if (!mainWindow) return null;
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ["openDirectory"],
  });
  if (result.canceled || result.filePaths.length === 0) {
    return null;
  }
  return result.filePaths[0];
});

// Select file using native dialog
ipcMain.handle("dialog:openFile", async (_event, filters?: Electron.FileFilter[]) => {
  if (!mainWindow) return null;
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ["openFile"],
    filters: filters,
  });
  if (result.canceled || result.filePaths.length === 0) {
    return null;
  }
  approveConfig(result.filePaths[0]); // only a .json is approved as a config
  return result.filePaths[0];
});

// Save file using native dialog
ipcMain.handle("dialog:saveFile", async (_event, options?: Electron.SaveDialogOptions) => {
  if (!mainWindow) return null;
  const result = await dialog.showSaveDialog(mainWindow, options || {});
  if (result.canceled || !result.filePath) {
    return null;
  }
  approveConfig(result.filePath);
  return result.filePath;
});

// Check if directory exists (supports symlinks to directories)
ipcMain.handle("directory:exists", (_event, filePath: string) => {
  if (!filePath) return false;
  try {
    const stats = fs.statSync(filePath);
    return stats.isDirectory();
  } catch {
    return false;
  }
});

// Get rclone version
ipcMain.handle("app:getRcloneVersion", async () => {
  try {
    const rclonePath = determineBinaryAbsolutePath();
    // execFile: no shell, the path is one argument whatever characters it has
    const { stdout } = await execFileAsync(rclonePath, ["version"]);

    // Parse version from output like "rclone v1.65.0"
    const match = stdout.match(/rclone v([\d.]+)/);
    return match ? match[1] : "unknown";
  } catch (error) {
    console.error("Failed to get rclone version:", error);
    return "not found";
  }
});

// Open external URL
ipcMain.on("app:openExternal", (_event, url: string) => {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    const allowed = EXTERNAL_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
    if (parsed.protocol !== "https:" || !allowed) {
      console.warn(`[Main] openExternal refused: ${url}`);
      return;
    }
    shell.openExternal(parsed.toString());
  } catch {
    console.warn(`[Main] openExternal refused, not a url: ${url}`);
  }
});

// ---------------------------------------------------------------------------------------------
// Config files (SC-13). The renderer can read and write ONLY:
//   - a .json file the user picked: in a dialog of the system, by dropping it on the window,
//     or the one restored from the previous start
//   - nothing else. The file with the last config path (userData/last-config-path.json) is handled
//     here, the renderer never gets its path.
// Before: file:read-json-sync / file:write-json-sync accepted any path on the disk.
// ---------------------------------------------------------------------------------------------
const approvedConfigs = new Set<string>();

const isJsonPath = (p: unknown): p is string => typeof p === "string" && p.toLowerCase().endsWith(".json");

function approveConfig(p: unknown) {
  if (isJsonPath(p)) approvedConfigs.add(path.resolve(p));
}

const isApprovedConfig = (p: unknown): p is string => isJsonPath(p) && approvedConfigs.has(path.resolve(p));

const NOT_APPROVED = "This file was not selected by the user as a config file.";

const lastPathFile = () => path.join(app.getPath("userData"), "last-config-path.json");

// A file dropped on the window. Sent by the preload script, which got the path from the real File object
// of the drop (webUtils.getPathForFile): the page can't make up a path here.
ipcMain.on("config:approve-dropped", (event, filePath: string) => {
  approveConfig(filePath);
  event.returnValue = true;
});

// The config used at the previous start, null when there is none
ipcMain.on("config:get-last-path", (event) => {
  try {
    const file = lastPathFile();
    const saved = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf-8")) : null;
    const lastPath = saved && typeof saved === "object" ? saved.lastPath : null;
    if (isJsonPath(lastPath)) {
      approveConfig(lastPath);
      event.returnValue = lastPath;
      return;
    }
  } catch (error) {
    console.error("Error reading the last config path:", error);
  }
  event.returnValue = null;
});

// null: forget the config
ipcMain.on("config:set-last-path", (event, filePath: string | null) => {
  try {
    if (filePath !== null && !isApprovedConfig(filePath)) {
      event.returnValue = { ok: false, error: NOT_APPROVED };
      return;
    }
    fs.writeFileSync(lastPathFile(), JSON.stringify({ lastPath: filePath }, null, 2), "utf-8");
    event.returnValue = { ok: true, error: null };
  } catch (error) {
    event.returnValue = { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
});

// Synchronous reading of a config file.
// Returns { exists, data, error } so the renderer can tell apart "file missing", "empty file"
// and "file with a syntax error" (the last one must never be treated as an empty config and overwritten).
ipcMain.on("config:read-sync", (event, filePath: string) => {
  if (!isApprovedConfig(filePath)) {
    event.returnValue = { exists: false, data: null, error: NOT_APPROVED };
    return;
  }
  try {
    if (!fs.existsSync(filePath)) {
      event.returnValue = { exists: false, data: null, error: null };
      return;
    }
    const content = fs.readFileSync(filePath, "utf-8");
    if (content.trim() === "") {
      event.returnValue = { exists: true, data: null, error: null };
      return;
    }
    event.returnValue = { exists: true, data: JSON.parse(content), error: null };
  } catch (error) {
    console.error("Error reading config:", error);
    event.returnValue = {
      exists: true,
      data: null,
      error: error instanceof Error ? error.message : String(error),
    };
  }
});

// Synchronous writing of a config file
ipcMain.on("config:write-sync", (event, { filePath, data }: { filePath: string; data: unknown }) => {
  if (!isApprovedConfig(filePath)) {
    event.returnValue = { ok: false, error: NOT_APPROVED };
    return;
  }
  // Returns { ok, error } so the renderer can tell the user why the config was not saved.
  // Written to a temporary file first and renamed over the target: a crash in the middle of the write
  // leaves the previous content, never half of a file.
  const tmp = `${filePath}.tmp`;
  try {
    // rename replaces also a read-only file (it needs only a writable directory): respect the protection of the file
    if (fs.existsSync(filePath)) fs.accessSync(filePath, fs.constants.W_OK);
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf-8");
    fs.renameSync(tmp, filePath);
    event.returnValue = { ok: true, error: null };
  } catch (error) {
    console.error("Error writing config:", error);
    try {
      fs.rmSync(tmp, { force: true });
    } catch {
      // nothing to clean
    }
    event.returnValue = { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
});

// Checks of all entries before Start: empty / missing folders, overlap, risky combinations with delete
ipcMain.handle("sync:preflight", (_event, entries: PreflightEntry[]) => {
  return preflight(Array.isArray(entries) ? entries : []);
});

// The rclone job which is running now (entries run strictly one at a time), null when idle
let currentJob: { abort: AbortController; stoppedByUser: boolean } | null = null;

export const STOPPED_BY_USER = "Stopped by user";

// Kills the running rclone. byUser: the row ends as "Stopped by user", not as an error
function stopCurrentJob(byUser: boolean) {
  if (!currentJob) return;
  currentJob.stoppedByUser = currentJob.stoppedByUser || byUser;
  currentJob.abort.abort();
}

// Stop button
ipcMain.on("sync:stop", () => stopCurrentJob(true));

// rclone must never outlive the application: without this it keeps copying (and deleting) with no UI
app.on("will-quit", () => stopCurrentJob(false));

// Start sync/copy operation
ipcMain.on("sync:start", async (event, options: SyncStartOptions) => {
  // only the last lines, for the context of an error (not the whole output of a job which can run for hours)
  const RECENT_LINES = 20;
  const recentLogs: string[] = [];
  const index = options.index;

  // the window can be gone while rclone still reports (closing the app during a sync)
  const send = (channel: string, payload: unknown) => {
    if (!event.sender.isDestroyed()) event.sender.send(channel, payload);
  };

  if (currentJob) {
    send("sync:end", { index, error: "Not started: another sync is already running.", duration: "0s" });
    return;
  }

  const job = { abort: new AbortController(), stoppedByUser: false };
  currentJob = job;

  try {
    // The same checks the renderer did before Start, repeated here:
    // state of the disk can change between the check and the moment this entry is reached (earlier entries can run for hours)
    const [check] = preflight([{ source: options.source, target: options.target, delete: options.deleteMode }]);
    if (check.problems.length > 0) {
      // one line: the card of the entry shows the first line of the error
      throw new Error(`Not started: ${check.problems.join(" ")}`);
    }

    const { default: driveCompression } = await import("../tools/driveCompression.js");

    // Preview (SC-17): the tools add --dry-run to rclone when DRY_RUN is set. They read it when the job
    // starts (synchronously, inside of the call below), and jobs run strictly one at a time, so the
    // variable is set only around that call. This way the frozen tools need no change.
    if (options.dryRun) process.env.DRY_RUN = "1";
    else delete process.env.DRY_RUN;

    // Throttle progress updates to prevent UI freezing
    let lastProgressSent = 0;
    let lastProgressData: ProgressData | null = null;
    // what the renderer has really got: the last progress is sent at the end when it was held back by the throttle
    let lastProgressSentData: ProgressData | null = null;
    const THROTTLE_MS = 300;

    // Wrap driveCompression in a promise that rejects on failure
    // so we can handle it in the catch block as requested.
    await new Promise<void>((resolve, reject) => {
      driveCompression({
        source: options.source,
        target: options.target,
        delete: options.deleteMode,
        signal: job.abort.signal,
        progressEvent: (data) => {
          const now = Date.now();
          lastProgressData = data;

          // Only send if enough time has passed since last update
          if (now - lastProgressSent >= THROTTLE_MS) {
            send("sync:progress", { index, data });
            lastProgressSent = now;
            lastProgressSentData = data;
          }
        },
        log: (line) => {
          // one chunk = up to 100 ms of output, many lines
          recentLogs.push(...line.split("\n"));
          if (recentLogs.length > RECENT_LINES) recentLogs.splice(0, recentLogs.length - RECENT_LINES);
          send("sync:log", { index, line });
        },
        end: (error, duration) => {
          // Send final progress update if there's one pending
          if (lastProgressData && lastProgressData !== lastProgressSentData) {
            send("sync:progress", { index, data: lastProgressData });
          }

          if (error) {
            reject({ error, duration });
          } else {
            send("sync:end", { index, error: null, duration });
            resolve();
          }
        },
      });
    });
  } catch (err) {
    let errorMessage = "";
    let duration = "0s";

    // Handle the custom error object from our Promise rejection
    if (err && typeof err === "object" && "error" in err) {
      const rejected = err as { error: string; duration: string };
      errorMessage = rejected.error;
      duration = rejected.duration;
    } else {
      errorMessage = err instanceof Error ? err.message : String(err);
    }

    // Killed on purpose: not an error, no translation and no log context
    if (job.abort.signal.aborted) {
      send("sync:end", {
        index,
        error: job.stoppedByUser ? STOPPED_BY_USER : "Stopped: the application was closed",
        duration,
      });
      return;
    }

    // In the language of the user, the original message stays as "Details: ..." (humanizeError.ts)
    errorMessage = humanizeError(errorMessage, { source: options.source, target: options.target });

    // Append log context for better debugging
    if (recentLogs.length > 0) {
      errorMessage += `\n\nRecent Logs:\n${recentLogs.slice(-10).join("\n")}`;
    }

    console.error("Sync operation failed:", errorMessage);
    send("sync:end", {
      index,
      error: errorMessage,
      duration: duration,
    });
  } finally {
    delete process.env.DRY_RUN;
    if (currentJob === job) currentJob = null;
  }
});
