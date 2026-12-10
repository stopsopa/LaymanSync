import { useCallback, useMemo, useSyncExternalStore } from "react";
import type { MainOptionalTypes } from "../../tools/commonTypes";
import { validateConfig, type ConfigLoad } from "./validateConfig";

class ConfigManager {
  private path: string | null = null;
  private listeners: Set<() => void> = new Set();
  private persistentStatePath: string | null = null;

  constructor(path: string | null = null) {
    this.path = path;
    this.initPersistentState();
  }

  private async initPersistentState() {
    try {
      const userDataPath = await window.electronAPI.getUserDataPath();
      // Ensure cross-platform path joining consistency
      const separator = userDataPath.includes("\\") ? "\\" : "/";
      this.persistentStatePath = userDataPath + separator + "last-config-path.json";

      const savedState = window.electronAPI.readJsonSync(this.persistentStatePath).data as {
        lastPath?: unknown;
      } | null;
      const lastPath = savedState && typeof savedState === "object" ? savedState.lastPath : null;
      if (typeof lastPath === "string" && lastPath) {
        // Restore only a file that still exists and holds a valid config,
        // otherwise a broken file would break the app on every start
        const file = window.electronAPI.readJsonSync(lastPath);
        if (file.exists && this.loadFrom(lastPath).ok) {
          this.setPath(lastPath);
        }
      }
    } catch (error) {
      console.error("Failed to initialize persistent config state:", error);
    }
  }

  /**
   * Subscribe to changes in the configuration (path or data).
   * @param listener Callback function
   * @returns Unsubscribe function
   */
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  // incremented on every change (path or data): what React compares to know that it has to render again
  private version = 0;

  getVersion = (): number => this.version;

  private notify(): void {
    this.version++;
    this.listeners.forEach((listener) => listener());
  }

  /**
   * Set the absolute path to the configuration file.
   * Passing null forgets the file (also in the persisted "last path" state).
   * @param path Absolute path or null
   */
  setPath(path: string | null): void {
    this.path = path;
    this.notify();

    if (this.persistentStatePath) {
      window.electronAPI.writeJsonSync(this.persistentStatePath, { lastPath: path });
    }
  }

  /**
   * Get the current configuration file path.
   * @returns The absolute path or null
   */
  getPath(): string | null {
    return this.path;
  }

  private loadFrom(path: string): ConfigLoad {
    const file = window.electronAPI.readJsonSync(path);
    if (file.error) {
      return { ok: false, reason: `File is not valid JSON: ${file.error}` };
    }
    // a missing or empty file is a new, empty config
    return validateConfig(file.data);
  }

  /**
   * Read and validate the configuration file from disk synchronously.
   * No path set, missing file or empty file -> valid empty config.
   */
  load(): ConfigLoad {
    if (!this.path) return { ok: true, data: [] };
    try {
      return this.loadFrom(this.path);
    } catch (error) {
      return { ok: false, reason: error instanceof Error ? error.message : String(error) };
    }
  }

  /**
   * Validated configuration data, or null if path is not set or the file is not a valid config.
   */
  get(): MainOptionalTypes[] | null {
    if (!this.path) return null;
    const loaded = this.load();
    return loaded.ok ? loaded.data : null;
  }

  /**
   * Reason why the selected file can't be used as a config, or null when it is fine.
   */
  getError(): string | null {
    const loaded = this.load();
    return loaded.ok ? null : loaded.reason;
  }

  /**
   * Write the configuration data to disk synchronously.
   * Refuses to write while the file on disk is not a valid config (never overwrite a foreign file).
   * @param data The configuration data to save
   * @returns true if successful, false otherwise
   */
  set(data: MainOptionalTypes[]): boolean {
    if (!this.path) return false;
    if (!this.load().ok) {
      // let the UI pick up the (possibly new) invalid state
      this.notify();
      return false;
    }
    if (!validateConfig(data).ok) return false;
    const success = window.electronAPI.writeJsonSync(this.path, data);
    if (success) {
      this.notify();
    }
    return success;
  }
}

// Export both the class for instantiation and a singleton instance for shared use
export { ConfigManager };
export const configManager = new ConfigManager();

/**
 * React hook to interact with the singleton ConfigManager.
 * It provides reactive access to path and data, and handles re-renders
 * when either changes.
 */
export function useConfigManager() {
  // useSyncExternalStore, not useState + subscribe in useEffect: with the latter a change which happened
  // between the first render and the moment the effect subscribed was missed for good. The last config
  // path is restored asynchronously right after the start, so it did happen: this hook kept the empty
  // config of the first render while the path was already set (all folders marked as missing, Start
  // finishing at once with nothing done).
  const tick = useSyncExternalStore(configManager.subscribe, configManager.getVersion);

  const setPath = useCallback((path: string | null) => {
    configManager.setPath(path);
  }, []);

  const setConfig = useCallback((data: MainOptionalTypes[]) => {
    return configManager.set(data);
  }, []);

  // Memoize the path and the loaded file so they don't change unless tick changes
  const path = tick >= 0 ? configManager.getPath() : null;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const loaded = useMemo(() => configManager.load(), [tick]);
  const data = useMemo(() => (loaded.ok ? loaded.data : []), [loaded]);

  return {
    path,
    setPath,
    data,
    /** null when the selected file is a valid config, otherwise a human readable reason */
    error: loaded.ok ? null : loaded.reason,
    getConfig: useCallback(() => configManager.get(), []),
    setConfig,
  };
}
