import { app, BrowserWindow, dialog, ipcMain, shell } from "electron";
import path from "path";
import { fileURLToPath } from "url";
import { exec } from "child_process";
import { promisify } from "util";
import { determineBinaryAbsolutePath } from "../tools/determineBinaryAbsolutePath.js";
import type { ProgressData, SyncEndResult, SyncStartOptions } from "../shared/ipc.js";

const execAsync = promisify(exec);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Disable sandboxing on macOS to prevent crashes
app.commandLine.appendSwitch("no-sandbox");
app.commandLine.appendSwitch("disable-gpu-sandbox");
app.commandLine.appendSwitch("disable-setuid-sandbox");

let mainWindow: BrowserWindow | null = null;

/**
 * The rclone run in progress (only one at a time).
 * Aborting it kills the rclone process: see "signal" in src/tools/driveCompression.ts
 */
type Run = {
  abort: AbortController;
  cancelled: boolean;
  deleteMode: boolean;
};

let currentRun: Run | null = null;

// set once user agreed to stop the run in the dialog shown on closing the window
let closeConfirmed = false;

function stopCurrentRun() {
  if (currentRun && !currentRun.cancelled) {
    currentRun.cancelled = true;
    currentRun.abort.abort();
  }
}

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
      webSecurity: false,
    },
    title: "LaymanSync",
  });

  if (process.platform === "darwin" && app.dock) {
    try {
      app.dock.setIcon(iconPath);
    } catch (e) {
      console.warn("Failed to set dock icon:", e);
    }
  }

  // rclone would keep copying/deleting in the background after the window is gone,
  // so closing the window during a run needs explicit decision
  mainWindow.on("close", (e) => {
    const win = mainWindow;

    if (!win || !currentRun || closeConfirmed) {
      return;
    }

    e.preventDefault();

    const operation = currentRun.deleteMode ? "sync" : "copy";

    dialog
      .showMessageBox(win, {
        type: "warning",
        buttons: ["Keep running", `Stop ${operation} and quit`],
        defaultId: 0,
        cancelId: 0,
        message: `The ${operation} is still running`,
        detail: `Quitting will stop it now. Files already processed stay as they are, you can run the same ${operation} again later to finish it.`,
      })
      .then(({ response }) => {
        if (response !== 1) {
          return;
        }
        closeConfirmed = true;
        stopCurrentRun();
        if (!win.isDestroyed()) {
          win.close();
        }
      });
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
    closeConfirmed = false;
  });

  // Load Vite dev server in development or built files in production
  if (isDev) {
    console.log(`[Main] Loading Dev URL: ${process.env.VITE_DEV_SERVER_URL}`);
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL!);
    mainWindow.webContents.openDevTools();
  } else {
    const htmlPath = path.join(appPath, "dist/index.html");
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

app.whenReady().then(createWindow);

app.on("window-all-closed", () => {
  app.quit();
});

// Never leave rclone running without the app: child process is not killed automatically when parent exits
app.on("will-quit", stopCurrentRun);
process.on("exit", stopCurrentRun);

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

// IPC Handlers

// Reveal directory in Finder/Explorer
ipcMain.on("directory:reveal", (_event, dirPath: string) => {
  shell.showItemInFolder(dirPath);
});

// Get rclone version
ipcMain.handle("app:getRcloneVersion", async () => {
  try {
    const rclonePath = determineBinaryAbsolutePath();
    const { stdout } = await execAsync(`"${rclonePath}" version`);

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
  shell.openExternal(url);
});

// Start sync/copy operation
ipcMain.on("sync:start", async (event, options: SyncStartOptions) => {
  const accumulatedLogs: string[] = [];

  // typed senders: payloads have to match the contract in src/shared/ipc.ts
  // rclone callbacks can still fire after the window was closed: sending to destroyed webContents throws
  const send = (channel: string, payload: unknown) => {
    if (!event.sender.isDestroyed()) {
      event.sender.send(channel, payload);
    }
  };
  const sendProgress = (data: ProgressData) => send("sync:progress", data);
  const sendLog = (line: string) => send("sync:log", line);
  const sendEnd = (result: SyncEndResult) => send("sync:end", result);

  if (currentRun) {
    // e.g. renderer was reloaded during a run and doesn't know about it
    sendEnd({
      error: "Another copy/sync operation is still running. Wait until it finishes, or quit the app to stop it.",
      duration: "0s",
    });
    return;
  }

  const run: Run = {
    abort: new AbortController(),
    cancelled: false,
    deleteMode: options.deleteMode,
  };

  currentRun = run;

  try {
    const { default: driveCompression } = await import("../tools/driveCompression.js");

    // Throttle progress updates to prevent UI freezing
    let lastProgressSent = 0;
    let lastProgressData: ProgressData | null = null;
    const THROTTLE_MS = 300;

    // Wrap driveCompression in a promise that rejects on failure
    // so we can handle it in the catch block as requested.
    await new Promise<void>((resolve, reject) => {
      driveCompression({
        sourceDir: options.sourceDir,
        destinationDir: options.destinationDir,
        delete: options.deleteMode,
        signal: run.abort.signal,
        progressEvent: (data) => {
          const now = Date.now();
          lastProgressData = data;

          // Only send if enough time has passed since last update
          if (now - lastProgressSent >= THROTTLE_MS) {
            sendProgress(data);
            lastProgressSent = now;
          }
        },
        log: (line) => {
          accumulatedLogs.push(line);
          sendLog(line);
        },
        end: (error, duration) => {
          // Send final progress update if there's one pending
          if (lastProgressData && Date.now() - lastProgressSent >= THROTTLE_MS) {
            sendProgress(lastProgressData);
          }

          if (error) {
            reject({ error, duration });
          } else {
            sendEnd({ error: null, duration });
            resolve();
          }
        },
      }).catch(reject); // errors thrown before rclone is spawned (missing source, missing binary) must reach the catch block
    });
  } catch (err) {
    let errorMessage = "";
    let duration = "0s";

    // Handle the custom error object from our Promise rejection: { error, duration }
    if (err && typeof err === "object" && "error" in err) {
      const rejected = err as { error: unknown; duration?: unknown };
      errorMessage = String(rejected.error);
      if (typeof rejected.duration === "string") {
        duration = rejected.duration;
      }
    } else if (err instanceof Error) {
      errorMessage = err.message;
    } else {
      errorMessage = String(err);
    }

    if (run.cancelled) {
      const operation = options.deleteMode ? "sync" : "copy";

      console.log(`Sync operation cancelled by user after ${duration}`);

      sendEnd({
        error: `The ${operation} was stopped before it finished.\n\nFiles already processed stay as they are. Run the same ${operation} again to finish it: only missing or changed files will be transferred.`,
        duration,
        cancelled: true,
      });

      return;
    }

    // Translation for Rclone exit code 7 (Fatal Error)
    if (errorMessage.includes("exited with code 7")) {
      const absSource = path.resolve(options.sourceDir);
      const absDest = path.resolve(options.destinationDir);

      const relativeToDest = path.relative(absDest, absSource);
      const sourceInsideDest = !relativeToDest.startsWith("..") && !path.isAbsolute(relativeToDest);

      const relativeToSource = path.relative(absSource, absDest);
      const destInsideSource = !relativeToSource.startsWith("..") && !path.isAbsolute(relativeToSource);

      let overlapReason = "";
      if (absSource === absDest) {
        overlapReason = "Source and destination are exactly the same directory.";
      } else if (sourceInsideDest) {
        overlapReason = "Source directory is INSIDE the destination directory.";
      } else if (destInsideSource) {
        overlapReason = "Destination directory is INSIDE the source directory.";
      }

      if (overlapReason) {
        errorMessage = `Sync Failed: Path Overlap Detected\n\n${overlapReason}\n\nThis is a fatal error in rclone (Code 7) because it would cause an infinite recursive copying loop.\n\nSource: ${absSource}\nDestination: ${absDest}`;
      } else {
        errorMessage = `Sync Failed: Fatal Rclone Error (Code 7)\n\nThis usually indicates a fatal system error or an issue with the paths provided.`;
      }
    }

    // Append log context for better debugging
    if (accumulatedLogs.length > 0) {
      errorMessage += `\n\nRecent Logs:\n${accumulatedLogs.slice(-10).join("\n")}`;
    }

    console.error("Sync operation failed:", errorMessage);
    sendEnd({
      error: errorMessage,
      duration: duration,
    });
  } finally {
    if (currentRun === run) {
      currentRun = null;
    }
  }
});

// Stop the running sync/copy operation (Cancel button)
ipcMain.on("sync:cancel", () => {
  stopCurrentRun();
});
