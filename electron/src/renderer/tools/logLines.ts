/**
 * What a line of the rclone log says about deleting. Pure, unit tested in logLines.test.ts.
 *
 * Lines of the bundled rclone 1.73.0 (-v), captured from real runs:
 *   2026/12/10 04:30:17 INFO  : extra.txt: Deleted
 *   2026/12/10 04:30:17 INFO  : olddir: Removing directory
 *   2026/12/10 04:30:17 NOTICE: extra.txt: Skipped delete as --dry-run is set (size 2)        <- preview
 *   2026/12/10 04:30:17 NOTICE: olddir: Skipped remove directory as --dry-run is set          <- preview
 *
 * The texts belong to rclone: when the bundled version changes (electron/download-bins.sh),
 * the end to end scenario "preview" fails if they changed.
 */

export type DeleteKind = "file" | "directory";

// anchored at both ends: the date at the start, the message at the end. A file called "x: Deleted.txt"
// which was only copied ends with ": Copied (new)" and does not match.
const PREFIX = "^\\d{4}/\\d{2}/\\d{2} \\d{2}:\\d{2}:\\d{2} (?:INFO|NOTICE)\\s*: .*: ";
const FILE = new RegExp(`${PREFIX}(?:Deleted|Skipped delete as --dry-run is set(?: \\(.*\\))?)$`);
const DIRECTORY = new RegExp(`${PREFIX}(?:Removing directory|Skipped remove directory as --dry-run is set)$`);

/** "file" / "directory" for a line about a deleted (or, in a preview, would-be deleted) item, otherwise null */
export function deleteKind(line: string): DeleteKind | null {
  // cheap test first: this runs for every line of the log
  if (!line.includes("elet") && !line.includes("emov")) return null;
  if (FILE.test(line)) return "file";
  if (DIRECTORY.test(line)) return "directory";
  return null;
}

/** "3 files", "1 file and 2 folders", "" when nothing */
export function describeDeleted(files: number, directories: number): string {
  const parts: string[] = [];
  if (files > 0) parts.push(`${files} ${files === 1 ? "file" : "files"}`);
  if (directories > 0) parts.push(`${directories} ${directories === 1 ? "folder" : "folders"}`);
  return parts.join(" and ");
}
