import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { deleteKind, describeDeleted } from "./logLines.ts";

describe("deleteKind", () => {
  it("real run", () => {
    assert.equal(deleteKind("2026/12/10 04:30:17 INFO  : extra.txt: Deleted"), "file");
    assert.equal(deleteKind("2026/12/10 04:30:17 INFO  : olddir/sub/f2.txt: Deleted"), "file");
    assert.equal(deleteKind("2026/12/10 04:30:17 INFO  : olddir/sub: Removing directory"), "directory");
  });

  it("preview (--dry-run)", () => {
    assert.equal(
      deleteKind("2026/12/10 04:30:17 NOTICE: extra.txt: Skipped delete as --dry-run is set (size 2)"),
      "file",
    );
    assert.equal(deleteKind("2026/12/10 04:30:17 NOTICE: a.txt: Skipped delete as --dry-run is set"), "file");
    assert.equal(
      deleteKind("2026/12/10 04:30:17 NOTICE: emptydir: Skipped remove directory as --dry-run is set"),
      "directory",
    );
  });

  it("everything else is not a delete", () => {
    for (const line of [
      "2026/12/10 04:30:17 INFO  : keep.txt: Copied (new)",
      "2026/12/10 04:30:17 INFO  : keep.txt: Copied (replaced existing)",
      "2026/12/10 04:30:17 NOTICE: keep.txt: Skipped copy as --dry-run is set (size 2)",
      "2026/12/10 04:30:17 INFO  :           2 B / 2 B, 100%, 0 B/s, ETA -",
      "2026/12/10 04:30:17 INFO  : There was nothing to transfer",
      "'/path/rclone' sync -v --transfers 4 '/a/Deleted' '/b'",
      "",
    ]) {
      assert.equal(deleteKind(line), null, line);
    }
  });

  it("a name which looks like the message is not taken for it", () => {
    assert.equal(deleteKind("2026/12/10 04:30:17 INFO  : report: Deleted.txt: Copied (new)"), null);
    assert.equal(deleteKind("2026/12/10 04:30:17 INFO  : Removing directory.txt: Copied (new)"), null);
    // and a file with such a name which IS deleted
    assert.equal(deleteKind("2026/12/10 04:30:17 INFO  : report: Deleted.txt: Deleted"), "file");
  });
});

describe("describeDeleted", () => {
  it("singular, plural, both, nothing", () => {
    assert.equal(describeDeleted(1, 0), "1 file");
    assert.equal(describeDeleted(12, 0), "12 files");
    assert.equal(describeDeleted(0, 1), "1 folder");
    assert.equal(describeDeleted(3, 2), "3 files and 2 folders");
    assert.equal(describeDeleted(0, 0), "");
  });
});
