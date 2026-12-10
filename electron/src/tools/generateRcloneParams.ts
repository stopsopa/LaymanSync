import fs from "node:fs";
import path from "node:path";
import { escapeFilePath } from "./escapeFilePath.js";

/**
 * Logic for generating rclone parameters.
 *
 * rclone copy -v --- always safe - just adds files
 * ||
 * rclone sync -v --- Mirror exactly (delete extras) - might be dangerous
 * -v -P
 * --transfers 4
 * --fast-list
 * source/ destination/
 */

/**
 * rclone commands usually handle trailing slashes automatically.
 * https://rclone.org/commands/rclone_copy/#options
 *    -d, --dir-slash               Append a slash to directory names (default true)
 */
export type Params = {
  delete: boolean;
  source: string;
  target: string;
};

/**
 * Derives the rclone action based on the 'delete' boolean.
 * true  => sync
 * false => copy
 */
export type ResolveAction<T extends boolean> = T extends true ? "sync" : "copy";

/**
 * Derived RcloneParams type.
 * It uses the generic P to determine if the first element should be "copy" or "sync".
 */
export type RcloneParams<P extends Params = Params> = [
  ResolveAction<P["delete"]>,
  ["-v", "--transfers", "4", "--fast-list", "--stats=1s", "--stats-one-line"],
  string, // resolved source
  string, // resolved target
];

/** C:\\dir, c:/dir, \\\\server\\share - a local path of Windows, not an rclone remote ("name:path") */
export const isWindowsDrivePath = (p: string): boolean => /^[a-zA-Z]:[\\/]/.test(p) || p.startsWith("\\\\");

const processPath = (name: string, p: string): string => {
  // If it contains a colon, assume it's a remote path and return as is.
  // Not for C:\\... - every path of Windows has a colon and would skip all the checks below.
  if (p.includes(":") && !isWindowsDrivePath(p)) {
    return p;
  }

  // It has to be absolute (path.win32: so a drive path is recognised on every system, also in tests on Linux)
  if (!(isWindowsDrivePath(p) ? path.win32.isAbsolute(p) : path.isAbsolute(p))) {
    throw new Error(`generateRcloneParams.ts error: ${name} path has to be absolute: ${p}`);
  }

  try {
    // Real directory validation
    const stats = fs.statSync(p);

    if (!stats.isDirectory()) {
      throw new Error(`${name} path exists but is not a directory: ${p}`);
    }
  } catch (e) {
    if (e instanceof Error) e.message = `generateRcloneParams.ts error: ${e.message}`;

    throw e;
  }

  return p;
};

/**
 * Generates rclone parameters based on input Params.
 * By using a generic <P extends Params>, TypeScript can track the literal
 * value of 'delete' (true/false) and narrow the return type accordingly.
 */
export default function generateRcloneParams<P extends Params>(params: P): RcloneParams<P> {
  const { delete: isDelete, source, target } = params;

  const finalSource = processPath("Source", source);
  const finalDestination = processPath("Destination", target);

  // No -P on purpose: with it (and no terminal) the stats have no newline at the end, so during one
  // big file nothing reaches the application. Without it: one complete stats line per second (parseProgress.ts)
  const result: RcloneParams<P> = [
    (isDelete ? "sync" : "copy") as ResolveAction<P["delete"]>,
    ["-v", "--transfers", "4", "--fast-list", "--stats=1s", "--stats-one-line"],
    finalSource,
    finalDestination,
    // quote
  ];

  if (process.env.BWLIMIT) {
    const flags = result[1] as string[];
    flags.push("--bwlimit", process.env.BWLIMIT);
  }

  if (process.env.DRY_RUN) {
    const flags = result[1] as string[];
    flags.push("--dry-run");
  }

  return result;
}

/**
 * Helper to get the parameters as a flat string or array of strings for execution.
 */
export function generateRcloneParamsStrings<P extends Params>(params: P) {
  const [action, flags, source, dest] = generateRcloneParams(params);
  return [action, ...flags, escapeFilePath(source), escapeFilePath(dest)].join(" ");
}
