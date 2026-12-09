/**
 * Single source of truth for the IPC contract between
 * main process <-> preload <-> renderer.
 *
 * WARNING: keep this file types-only (no runtime code, no imports).
 * It is imported with "import type" from three separately compiled worlds
 * (main: NodeNext ESM, preload: CommonJS, renderer: Vite bundler),
 * so it has to be erased completely at compile time.
 */

/**
 * Same shape as ProgressData in src/tools/driveCompression.ts
 * (not imported from there, because that module depends on node APIs which are not available
 * to the renderer type-check). main.ts passes the value from tools to a function typed with this one,
 * so the compiler reports it if the two ever drift apart.
 */
export type ProgressData = {
  progressPercentHuman: string;
  totalTimePassedHuman: string;
  estimatedTotalTimeHuman: string;
  estimatedRemainingTimeHuman: string;
};

export type SyncStartOptions = {
  sourceDir: string;
  destinationDir: string;
  deleteMode: boolean;
};

export type SyncEndResult = {
  error: string | null;
  duration: string;
  // true when the run was stopped by the user (Cancel button or quitting the app), error is set too
  cancelled?: boolean;
};

export type Unsubscribe = () => void;

/**
 * What preload exposes as window.electronAPI
 */
export type ElectronAPI = {
  getPathForFile: (file: File) => string;
  revealDirectory: (dirPath: string) => void;
  getRcloneVersion: () => Promise<string>;
  openExternal: (url: string) => void;
  startSync: (options: SyncStartOptions) => void;
  // stop the running rclone process, result arrives through onSyncEnd with cancelled: true
  cancelSync: () => void;
  onSyncProgress: (callback: (data: ProgressData) => void) => Unsubscribe;
  onSyncLog: (callback: (line: string) => void) => Unsubscribe;
  onSyncEnd: (callback: (result: SyncEndResult) => void) => Unsubscribe;
};
