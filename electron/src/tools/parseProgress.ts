/**
 * Parsing of the stats lines of rclone (flags: -v --stats=1s --stats-one-line, WITHOUT -P).
 *
 * Without -P rclone writes one complete line per second to stderr:
 *   2026/12/09 17:45:57 INFO  :     8.027 MiB / 40 MiB, 20%, 0 B/s, ETA -
 *   2026/12/09 17:45:58 INFO  :    16.027 MiB / 40 MiB, 40%, 8.027 MiB/s, ETA 2s
 *   2026/12/10 01:03:16 INFO  :           0 B / 0 B, -, 0 B/s, ETA -            <- nothing to transfer (yet)
 *
 * (With -P and no terminal it printed the stats with no newline at the end, so during one big file
 *  no line was ever completed: no progress and no log until the file finished.)
 */

const STATS = /(?:^|\s)[\d.]+ ?[A-Za-z]+ \/ [\d.]+ ?[A-Za-z]+, (-|\d+%), /;

/** percent of a stats line, null when the line is not a stats line or has no percent ("0 B / 0 B, -, ...") */
export function parseProgressPercent(line: string): number | null {
  const match = line.match(STATS);
  if (!match || match[1] === "-") return null;
  return parseInt(match[1], 10);
}

/** true for the once-per-second stats line, also the one without percent */
export function isStatsLine(line: string): boolean {
  return STATS.test(line);
}
