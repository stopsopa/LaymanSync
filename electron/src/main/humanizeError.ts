import { detectOverlap, overlapMessage } from "./preflight.js";

/**
 * Error of one entry in the language of the user (SC-09).
 * Pure (no electron import): /bin/bash ts.sh --test electron/src/main/humanizeError.test.ts
 *
 * The first line is what the card of the entry shows under the progress bar, so it has to say
 * on its own what happened. The original message is never hidden: it follows as "Details: ...".
 */

// https://rclone.org/docs/#exit-code
const EXIT_CODES: Record<string, string> = {
  "1": "rclone was started with wrong parameters. This is a bug of the application, please report it.",
  "2": "The copy failed with an error rclone could not classify. See the log of this entry.",
  "3": "A folder was not found. Is the drive connected?",
  "4": "A file was not found. It may have been removed while the copy was running.",
  "5": "A temporary error interrupted the copy. Starting again may help.",
  "6": "Some files were not copied. See the log of this entry for the files, then start again.",
  "7": "rclone stopped with a fatal error. This usually means a problem with the folders of this entry.",
  "8": "The transfer limit was reached.",
  "9": "Nothing was copied: there were no files to transfer.",
  "10": "The time limit was reached.",
};

export function humanizeError(raw: string, ctx: { source: string; target: string }): string {
  const text = String(raw ?? "");
  let human: string | null = null;
  let match: RegExpMatchArray | null;

  if (/^Not started:/.test(text) || text === "Stopped by user") {
    // already written for the user (pre-flight checks in main.ts, Stop button)
    return text;
  }

  if ((match = text.match(/ENOENT.*stat '(.+)'/))) {
    human = `Folder not found: ${match[1]}. Is the drive connected?`;
  } else if (/has to be absolute/.test(text)) {
    human = "Source or destination is not set.";
  } else if ((match = text.match(/exists but is not a directory: (.+)$/m))) {
    human = `${match[1]} is a file, not a folder.`;
  } else if (/EACCES|EPERM/.test(text)) {
    human = "No permission to read or write one of the folders of this entry.";
  } else if ((match = text.match(/exited with code (\d+)/))) {
    human = EXIT_CODES[match[1]] ?? `rclone ended with an unknown error (code ${match[1]}).`;

    if (match[1] === "7" && ctx.source && ctx.target) {
      const overlap = overlapMessage(detectOverlap(ctx.source, ctx.target));
      if (overlap) {
        human = `${overlap} One folder can't be copied into itself.`;
      }
    }
  }

  if (!human) return text;

  return `${human}\nDetails: ${text}`;
}
