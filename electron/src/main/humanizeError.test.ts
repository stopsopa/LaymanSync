import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { humanizeError } from "./humanizeError.js";

/**
 * /bin/bash ts.sh --test electron/src/main/humanizeError.test.ts
 */
describe("humanizeError", () => {
  const ctx = { source: "/data/photos", target: "/Volumes/Backup/photos" };
  const first = (raw: string, c = ctx) => humanizeError(raw, c).split("\n")[0];

  it("folder which does not exist", () => {
    const raw = "generateRcloneParams.ts error: ENOENT: no such file or directory, stat '/Volumes/Backup/x'";
    assert.equal(first(raw), "Folder not found: /Volumes/Backup/x. Is the drive connected?");
    assert.equal(humanizeError(raw, ctx).split("\n")[1], `Details: ${raw}`);
  });

  it("empty path, file instead of a folder, permissions", () => {
    assert.equal(
      first("generateRcloneParams.ts error: Source path has to be absolute: "),
      "Source or destination is not set.",
    );
    assert.equal(
      first("generateRcloneParams.ts error: Destination path exists but is not a directory: /tmp/file.txt"),
      "/tmp/file.txt is a file, not a folder.",
    );
    assert.match(first("EACCES: permission denied, stat '/root/x'"), /^No permission/);
  });

  it("exit codes of rclone", () => {
    assert.match(first("Process exited with code 3"), /^A folder was not found/);
    assert.match(first("Process exited with code 5"), /Starting again may help/);
    assert.match(first("Process exited with code 6"), /^Some files were not copied/);
    assert.equal(first("Process exited with code 99"), "rclone ended with an unknown error (code 99).");
  });

  it("code 7 names the overlap when there is one", () => {
    assert.match(first("Process exited with code 7"), /^rclone stopped with a fatal error/);
    assert.equal(
      first("Process exited with code 7", { source: "/a/b", target: "/a" }),
      "Source folder is inside the destination folder. One folder can't be copied into itself.",
    );
  });

  it("messages already written for the user and unknown ones are not changed", () => {
    assert.equal(
      humanizeError("Not started: Destination folder is not set.", ctx),
      "Not started: Destination folder is not set.",
    );
    assert.equal(humanizeError("Stopped by user", ctx), "Stopped by user");
    assert.equal(humanizeError("something nobody has seen yet", ctx), "something nobody has seen yet");
  });
});
