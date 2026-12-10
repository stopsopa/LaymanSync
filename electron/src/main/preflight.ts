import path from "path";
import fs from "fs";
import { isWindowsDrivePath } from "../tools/generateRcloneParams.js";

/**
 * Checks done before any rclone process is started (SC-04).
 * Pure node (no electron import) so it can be unit tested: /bin/bash ts.sh --test electron/src/main/preflight.test.ts
 *
 *   problems  the entry can't run - Start is blocked
 *   warnings  the entry can run, but the result is probably not what the user wants
 */

export type PreflightEntry = { source?: string; target?: string; delete?: boolean };

export type PreflightResult = { index: number; problems: string[]; warnings: string[] };

export type Overlap = "same" | "source-in-target" | "target-in-source" | null;

type PathModule = Pick<typeof path, "resolve" | "relative" | "isAbsolute" | "sep">;

/**
 * Purely on strings, nothing is read from disk. Give it real paths (see realPath below)
 * if symlinks or different spelling of the same directory have to be detected.
 * pathModule: for tests of Windows paths on other systems (path.win32)
 */
export function detectOverlap(source: string, target: string, pathModule: PathModule = path): Overlap {
  const absSource = pathModule.resolve(source);
  const absTarget = pathModule.resolve(target);

  if (absSource === absTarget) return "same";

  // /a/b vs /a/bc -> "../bc": not inside. A directory called "..x" is not a step up either.
  const inside = (parent: string, child: string) => {
    const rel = pathModule.relative(parent, child);
    return rel !== "" && rel !== ".." && !rel.startsWith(".." + pathModule.sep) && !pathModule.isAbsolute(rel);
  };

  if (inside(absTarget, absSource)) return "source-in-target";
  if (inside(absSource, absTarget)) return "target-in-source";
  return null;
}

export function overlapMessage(overlap: Overlap): string | null {
  switch (overlap) {
    case "same":
      return "Source and destination are the same folder.";
    case "source-in-target":
      return "Source folder is inside the destination folder.";
    case "target-in-source":
      return "Destination folder is inside the source folder.";
    default:
      return null;
  }
}

// The tools treat "name:path" as rclone remote and do not check it. C:\dir is a local path, on every system.
const isRemote = (p: string) => p.includes(":") && !isWindowsDrivePath(p) && !path.isAbsolute(p);
const isAbsolute = (p: string) => path.isAbsolute(p) || isWindowsDrivePath(p);

// Symlinks, /Volumes/X/../X and (on case-insensitive disks) different letter case resolved to one spelling
function realPath(p: string): string {
  try {
    return fs.realpathSync.native(p);
  } catch {
    return path.resolve(p);
  }
}

type Checked = { real: string | null; problems: string[] };

function checkDirectory(label: "Source" | "Destination", p: string | undefined): Checked {
  if (!p) return { real: null, problems: [`${label} folder is not set.`] };
  if (isRemote(p)) return { real: null, problems: [] };
  if (!isAbsolute(p)) return { real: null, problems: [`${label} has to be an absolute path: ${p}`] };

  let stats: fs.Stats;
  try {
    stats = fs.statSync(p);
  } catch {
    return { real: null, problems: [`${label} folder does not exist: ${p} - is the drive connected?`] };
  }
  if (!stats.isDirectory()) return { real: null, problems: [`${label} is a file, not a folder: ${p}`] };

  return { real: realPath(p), problems: [] };
}

function isEmptyDirectory(p: string): boolean {
  try {
    const dir = fs.opendirSync(p);
    try {
      return dir.readSync() === null;
    } finally {
      dir.closeSync();
    }
  } catch {
    return false;
  }
}

export function preflight(entries: PreflightEntry[]): PreflightResult[] {
  const results: PreflightResult[] = [];
  // real path of the target (or the raw string when it can't be resolved) -> indexes of entries writing there
  const byTarget = new Map<string, number[]>();

  entries.forEach((entry, index) => {
    const problems: string[] = [];
    const warnings: string[] = [];

    const source = checkDirectory("Source", entry?.source);
    const target = checkDirectory("Destination", entry?.target);
    problems.push(...source.problems, ...target.problems);

    if (source.real && target.real) {
      const message = overlapMessage(detectOverlap(source.real, target.real));
      if (message) problems.push(message);
    }

    if (entry?.delete && source.real && isEmptyDirectory(source.real)) {
      warnings.push(
        "Source folder is empty and delete is enabled: everything in the destination will be deleted. Is the right drive connected?",
      );
    }

    const targetKey = target.real ?? entry?.target;
    if (targetKey) {
      byTarget.set(targetKey, [...(byTarget.get(targetKey) ?? []), index]);
    }

    results.push({ index, problems, warnings });
  });

  for (const indexes of byTarget.values()) {
    if (indexes.length < 2 || !indexes.some((i) => entries[i]?.delete)) continue;
    for (const i of indexes) {
      const others = indexes
        .filter((o) => o !== i)
        .map((o) => `#${o + 1}`)
        .join(", ");
      results[i].warnings.push(
        entries[i]?.delete
          ? `Same destination as entry ${others}. Delete is enabled here: files copied there by the other entry will be deleted.`
          : `Same destination as entry ${others} which has delete enabled: files copied by this entry will be deleted by it.`,
      );
    }
  }

  return results;
}
