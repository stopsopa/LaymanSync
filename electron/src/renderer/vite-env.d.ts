/// <reference types="vite/client" />

import type { ElectronAPI } from "../shared/electronApi";

declare global {
  interface Window {
    // exposed by src/preload/preload.ts, defined in src/shared/electronApi.ts
    electronAPI: ElectronAPI;
  }
}

export {};
