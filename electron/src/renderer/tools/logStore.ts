/**
 * Logs of the entries, kept OUTSIDE of React state (SC-08).
 *
 * Before: every chunk of the log did  logs: [...prev.logs, line]  in the state of Wizard (a copy of the
 * whole array), re-rendered the whole card and joined the whole log into one string. With rclone -v
 * (one line per file) a backup of 100k files got slower and slower and the memory grew without limit.
 *
 * Now:
 *   - every entry keeps only the last MAX_LINES lines (the number of dropped lines is counted)
 *   - appending is cheap and causes no React render at all
 *   - who shows the log (LogView.tsx) subscribes and repaints at most a few times per second
 *
 * Pure: no React, no window - unit tested in logStore.test.ts
 */

// with the extension: this file is also loaded by node directly, in the unit tests
import { deleteKind } from "./logLines.ts";

export const MAX_LINES = 2000;

export type EntryLog = {
  // the last lines, at most `max` of them
  lines: string[];
  // how many older lines were dropped
  dropped: number;
  // Deleted (in a preview: would be deleted) files and directories of the WHOLE run, counted when the
  // lines arrive: the lines themselves may be long gone, only the last ones are kept
  deletedFiles: number;
  deletedDirectories: number;
};

const EMPTY: EntryLog = { lines: [], dropped: 0, deletedFiles: 0, deletedDirectories: 0 };

export class LogStore {
  private entries = new Map<number, EntryLog>();
  private listeners = new Map<number, Set<() => void>>();
  private max: number;
  // incremented by clear(): who shows a log knows that what it has rendered belongs to a previous run,
  // also when the new run already has as many lines as the old one had
  private generation = 0;

  getGeneration(): number {
    return this.generation;
  }

  constructor(max = MAX_LINES) {
    this.max = max;
  }

  /** chunk: one or more lines separated by "\n" (main sends up to 100 ms of output at once) */
  append(index: number, chunk: string): void {
    let entry = this.entries.get(index);
    if (!entry) {
      entry = { lines: [], dropped: 0, deletedFiles: 0, deletedDirectories: 0 };
      this.entries.set(index, entry);
    }
    for (const line of chunk.split("\n")) {
      entry.lines.push(line);
      const kind = deleteKind(line);
      if (kind === "file") entry.deletedFiles++;
      else if (kind === "directory") entry.deletedDirectories++;
    }

    // trimmed with some slack (not on every line over the limit): splice of a big array is not free
    const over = entry.lines.length - this.max;
    if (over > 0 && (over >= this.max / 10 || entry.lines.length > this.max * 1.1)) {
      this.trim(entry);
    }
    this.notify(index);
  }

  private trim(entry: EntryLog): void {
    const over = entry.lines.length - this.max;
    if (over > 0) {
      entry.lines.splice(0, over);
      entry.dropped += over;
    }
  }

  /** the log of one entry, already cut to the limit */
  get(index: number): EntryLog {
    const entry = this.entries.get(index);
    if (!entry) return EMPTY;
    this.trim(entry);
    return entry;
  }

  /** all lines the entry ever produced, also the dropped ones */
  total(index: number): number {
    const entry = this.entries.get(index);
    return entry ? entry.lines.length + entry.dropped : 0;
  }

  /** forget everything (new run, Reset, the list of entries changed) */
  clear(): void {
    const indexes = [...this.entries.keys()];
    this.entries.clear();
    this.generation++;
    indexes.forEach((index) => this.notify(index));
  }

  /** listener is called (synchronously, with no arguments) after every change of the log of that entry */
  subscribe(index: number, listener: () => void): () => void {
    let set = this.listeners.get(index);
    if (!set) {
      set = new Set();
      this.listeners.set(index, set);
    }
    set.add(listener);
    return () => {
      set.delete(listener);
    };
  }

  private notify(index: number): void {
    this.listeners.get(index)?.forEach((listener) => listener());
  }
}

/** the one store of the application */
export const logStore = new LogStore();
