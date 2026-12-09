import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from "electron";
import type { ElectronAPI, ProgressData, SyncEndResult } from "../shared/ipc.js";

// Expose protected methods that allow the renderer process to use
// the ipcRenderer without exposing the entire object
const electronAPI: ElectronAPI = {
  // Tool to get file path from File object (standard in modern Electron)
  getPathForFile: (file) => webUtils.getPathForFile(file),

  // Reveal directory in Finder/Explorer
  revealDirectory: (dirPath) => ipcRenderer.send("directory:reveal", dirPath),

  // Get rclone version
  getRcloneVersion: () => ipcRenderer.invoke("app:getRcloneVersion"),

  // Open URL in system browser
  openExternal: (url) => ipcRenderer.send("app:openExternal", url),

  // Start sync/copy operation
  startSync: (options) => ipcRenderer.send("sync:start", options),

  // Stop running sync/copy operation
  cancelSync: () => ipcRenderer.send("sync:cancel"),

  // Listen for sync progress events
  onSyncProgress: (callback) => {
    const listener = (_event: IpcRendererEvent, data: ProgressData) => callback(data);
    ipcRenderer.on("sync:progress", listener);
    return () => ipcRenderer.removeListener("sync:progress", listener);
  },

  // Listen for sync log events
  onSyncLog: (callback) => {
    const listener = (_event: IpcRendererEvent, line: string) => callback(line);
    ipcRenderer.on("sync:log", listener);
    return () => ipcRenderer.removeListener("sync:log", listener);
  },

  // Listen for sync end events
  onSyncEnd: (callback) => {
    const listener = (_event: IpcRendererEvent, result: SyncEndResult) => callback(result);
    ipcRenderer.on("sync:end", listener);
    return () => ipcRenderer.removeListener("sync:end", listener);
  },
};

contextBridge.exposeInMainWorld("electronAPI", electronAPI);
