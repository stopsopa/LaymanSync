/**
 * The one definition of window.electronAPI: what the preload script exposes to the page.
 *   src/preload/preload.ts        implements it (the object given to contextBridge has this type)
 *   src/renderer/vite-env.d.ts    declares window.electronAPI with it
 * Before it was written twice, by hand, and had to be changed in both places.
 *
 * Types only: nothing of this file ends up in the bundles.
 */
import type { ProgressData } from "../tools/commonTypes.js";

// the parts of Electron.FileFilter / Electron.SaveDialogOptions the app uses (the renderer has no types of electron)
export type FileFilter = { name: string; extensions: string[] };
export type SaveFileOptions = { title?: string; defaultPath?: string; filters?: FileFilter[] };

export type PreflightEntry = { source?: string; target?: string; delete?: boolean };
export type PreflightResult = { index: number; problems: string[]; warnings: string[] };
export type Saved = { ok: boolean; error: string | null };

export type SyncStartOptions = {
  source: string;
  target: string;
  deleteMode: boolean;
  // true: rclone --dry-run, nothing is copied nor deleted (Preview)
  dryRun?: boolean;
  index: number;
};
export type SyncProgressEvent = { index: number; data: ProgressData };
export type SyncLogEvent = { index: number; line: string };
export type SyncEndEvent = { index: number; error: string | null; duration: string };

export type ElectronAPI = {
  // "darwin" | "win32" | "linux" ... for texts which differ between systems
  platform: string;

  // path of a File object of a drop
  getPathForFile: (file: File) => string;
  // opens the directory in Finder / Explorer
  revealDirectory: (dirPath: string) => void;
  getRcloneVersion: () => Promise<string>;
  // only https links to the sites listed in main.ts are opened
  openExternal: (url: string) => void;

  // Config files. Main reads and writes only a .json the user picked (dialog, drop, last start)
  readConfigSync: (filePath: string) => { exists: boolean; data: unknown; error: string | null };
  writeConfigSync: (filePath: string, data: unknown) => Saved;
  getLastConfigPath: () => string | null;
  setLastConfigPath: (filePath: string | null) => Saved;
  // path of a dropped file + main is told that the user chose it as a config
  getPathForConfigFile: (file: File) => string;

  // native dialogs, null when cancelled
  openDirectory: () => Promise<string | null>;
  openFile: (filters?: FileFilter[]) => Promise<string | null>;
  saveFile: (options?: SaveFileOptions) => Promise<string | null>;

  // true only for an existing directory (also through a symlink)
  directoryExists: (path: string) => Promise<boolean>;
  // checks of all entries before Start (problems block the run, warnings do not)
  preflight: (entries: PreflightEntry[]) => Promise<PreflightResult[]>;

  startSync: (options: SyncStartOptions) => void;
  // kills the running rclone
  stopSync: () => void;
  // each returns the function which removes the listener
  onSyncProgress: (callback: (event: SyncProgressEvent) => void) => () => void;
  onSyncLog: (callback: (event: SyncLogEvent) => void) => () => void;
  onSyncEnd: (callback: (event: SyncEndEvent) => void) => () => void;
};
