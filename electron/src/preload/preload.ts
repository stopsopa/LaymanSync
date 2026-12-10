import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from "electron";
import type { ElectronAPI, SyncProgressEvent, SyncLogEvent, SyncEndEvent } from "../shared/electronApi.js";

// Expose protected methods that allow the renderer process to use
// the ipcRenderer without exposing the entire object.
// The shape is defined once in src/shared/electronApi.ts (descriptions of the methods are there).
const api: ElectronAPI = {
  platform: process.platform,

  // Tool to get file path from File object (standard in modern Electron)
  getPathForFile: (file) => webUtils.getPathForFile(file),

  revealDirectory: (dirPath) => ipcRenderer.send("directory:reveal", dirPath),

  getRcloneVersion: () => ipcRenderer.invoke("app:getRcloneVersion"),

  openExternal: (url) => ipcRenderer.send("app:openExternal", url),

  // Config files. Main reads and writes only a .json the user picked (dialog, drop, last start) - see main.ts
  readConfigSync: (filePath) => ipcRenderer.sendSync("config:read-sync", filePath),
  writeConfigSync: (filePath, data) => ipcRenderer.sendSync("config:write-sync", { filePath, data }),
  getLastConfigPath: () => ipcRenderer.sendSync("config:get-last-path"),
  setLastConfigPath: (filePath) => ipcRenderer.sendSync("config:set-last-path", filePath),
  // The path comes from the File object of the drop, the page can't pass a path of its own.
  getPathForConfigFile: (file) => {
    const filePath = webUtils.getPathForFile(file);
    ipcRenderer.sendSync("config:approve-dropped", filePath);
    return filePath;
  },

  openDirectory: () => ipcRenderer.invoke("dialog:openDirectory"),
  openFile: (filters) => ipcRenderer.invoke("dialog:openFile", filters),
  saveFile: (options) => ipcRenderer.invoke("dialog:saveFile", options),

  directoryExists: (path) => ipcRenderer.invoke("directory:exists", path),

  preflight: (entries) => ipcRenderer.invoke("sync:preflight", entries),

  startSync: (options) => ipcRenderer.send("sync:start", options),
  stopSync: () => ipcRenderer.send("sync:stop"),

  onSyncProgress: (callback) => {
    const listener = (_event: IpcRendererEvent, data: SyncProgressEvent) => callback(data);
    ipcRenderer.on("sync:progress", listener);
    return () => ipcRenderer.removeListener("sync:progress", listener);
  },

  onSyncLog: (callback) => {
    const listener = (_event: IpcRendererEvent, data: SyncLogEvent) => callback(data);
    ipcRenderer.on("sync:log", listener);
    return () => ipcRenderer.removeListener("sync:log", listener);
  },

  onSyncEnd: (callback) => {
    const listener = (_event: IpcRendererEvent, result: SyncEndEvent) => callback(result);
    ipcRenderer.on("sync:end", listener);
    return () => ipcRenderer.removeListener("sync:end", listener);
  },
};

contextBridge.exposeInMainWorld("electronAPI", api);
