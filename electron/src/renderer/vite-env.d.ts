/// <reference types="vite/client" />

declare global {
  interface Window {
    electronAPI: {
      getPathForFile: (file: File) => string;
      revealDirectory: (dirPath: string) => void;
      getRcloneVersion: () => Promise<string>;
      openExternal: (url: string) => void;
      getUserDataPath: () => Promise<string>;
      readJsonSync: (filePath: string) => { exists: boolean; data: unknown; error: string | null };
      writeJsonSync: (filePath: string, data: any) => { ok: boolean; error: string | null };
      openDirectory: () => Promise<string | null>;
      openFile: (filters?: Electron.FileFilter[]) => Promise<string | null>;
      saveFile: (options?: Electron.SaveDialogOptions) => Promise<string | null>;
      checkPathExists: (path: string) => Promise<boolean>;
      preflight: (
        entries: { source?: string; target?: string; delete?: boolean }[],
      ) => Promise<{ index: number; problems: string[]; warnings: string[] }[]>;
      startSync: (options: { source: string; target: string; deleteMode: boolean; index: number }) => void;
      stopSync: () => void;
      onSyncProgress: (callback: (data: { index: number; data: any }) => void) => () => void;
      onSyncLog: (callback: (data: { index: number; line: string }) => void) => () => void;
      onSyncEnd: (callback: (result: { index: number; error: string | null; duration: string }) => void) => () => void;
    };
  }
}

export {};
