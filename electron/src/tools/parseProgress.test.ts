import { describe, it } from "node:test";
import assert from "node:assert";
import { parseProgressPercent, isStatsLine } from "./parseProgress.js";

/**
 * /bin/bash ts.sh --test electron/src/tools/parseProgress.test.ts
 */
describe("parseProgress", () => {
  // real lines of rclone 1.73.0 without -P
  const stats20 = "2026/12/09 17:45:57 INFO  :     8.027 MiB / 40 MiB, 20%, 0 B/s, ETA -";
  const stats40 = "2026/12/09 17:45:58 INFO  :    16.027 MiB / 40 MiB, 40%, 8.027 MiB/s, ETA 2s";
  const statsNone = "2026/12/10 01:03:16 INFO  :           0 B / 0 B, -, 0 B/s, ETA -";
  const copied = "2026/12/09 17:45:47 INFO  : big.bin: Copied (new)";
  const notice = '2026/12/10 01:03:16 NOTICE: Config file "/Users/x/.config/rclone/rclone.conf" not found - using defaults';

  it("percent of a stats line inside of a log line", () => {
    assert.strictEqual(parseProgressPercent(stats20), 20);
    assert.strictEqual(parseProgressPercent(stats40), 40);
    assert.strictEqual(parseProgressPercent("40 MiB / 40 MiB, 100%, 8 MiB/s, ETA 0s"), 100);
  });

  it("old format with the counter of transfers", () => {
    assert.strictEqual(parseProgressPercent("299.147 MiB / 662.034 MiB, 45%, 0 B/s, ETA - (xfr#8137/18149)"), 45);
  });

  it("no percent", () => {
    assert.strictEqual(parseProgressPercent(statsNone), null);
    assert.strictEqual(parseProgressPercent(copied), null);
    assert.strictEqual(parseProgressPercent(notice), null);
    assert.strictEqual(parseProgressPercent(""), null);
  });

  it("name of a file which looks a bit like stats is not stats", () => {
    assert.strictEqual(parseProgressPercent("2026/12/09 17:45:47 INFO  : report 50%, final.txt: Copied (new)"), null);
    assert.strictEqual(isStatsLine("2026/12/09 17:45:47 INFO  : a / b, 50%.txt: Copied (new)"), false);
  });

  it("isStatsLine", () => {
    assert.strictEqual(isStatsLine(stats20), true);
    assert.strictEqual(isStatsLine(statsNone), true);
    assert.strictEqual(isStatsLine(copied), false);
    assert.strictEqual(isStatsLine(notice), false);
  });
});
