import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { detectOverlap, preflight } from "./preflight.js";

/**
 * /bin/bash ts.sh --test electron/src/main/preflight.test.ts
 */
describe("detectOverlap", () => {
  it("same directory", () => {
    assert.equal(detectOverlap("/a/b", "/a/b"), "same");
    assert.equal(detectOverlap("/a/b/", "/a/b"), "same");
    assert.equal(detectOverlap("/a/x/../b", "/a/b"), "same");
  });

  it("nested both ways", () => {
    assert.equal(detectOverlap("/a/b", "/a"), "source-in-target");
    assert.equal(detectOverlap("/a", "/a/b/c"), "target-in-source");
  });

  it("siblings are not an overlap, also with common prefix", () => {
    assert.equal(detectOverlap("/a/b", "/a/bc"), null);
    assert.equal(detectOverlap("/a/bc", "/a/b"), null);
    assert.equal(detectOverlap("/a/b", "/c/d"), null);
  });

  it("directory with a name starting with two dots is a child, not a step up", () => {
    assert.equal(detectOverlap("/a", "/a/..b"), "target-in-source");
  });

  it("windows paths", () => {
    assert.equal(detectOverlap("C:\\data\\x", "C:\\data", path.win32), "source-in-target");
    assert.equal(detectOverlap("C:\\data", "D:\\data", path.win32), null);
  });
});

describe("preflight", () => {
  let root = "";
  const dir = (...parts: string[]) => path.join(root, ...parts);

  before(() => {
    root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "preflight-")));
    for (const d of ["src", "src/inner", "dst", "dst2", "empty"]) fs.mkdirSync(dir(d), { recursive: true });
    fs.writeFileSync(dir("src", "inner", "file.txt"), "x");
    fs.writeFileSync(dir("src", "file.txt"), "x");
    fs.writeFileSync(dir("dst", "file.txt"), "x");
    fs.symlinkSync(dir("dst"), dir("dst-link"));
  });

  after(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it("valid entry has no problems and no warnings", () => {
    assert.deepEqual(preflight([{ source: dir("src"), target: dir("dst"), delete: true }]), [
      { index: 0, problems: [], warnings: [] },
    ]);
  });

  it("empty and missing fields", () => {
    const [a, b] = preflight([{ source: "", target: "" }, {}]);
    assert.deepEqual(a.problems, ["Source folder is not set.", "Destination folder is not set."]);
    assert.deepEqual(b.problems, a.problems);
  });

  it("relative path, missing folder, file instead of folder", () => {
    const [a, b, c] = preflight([
      { source: "relative/dir", target: dir("dst") },
      { source: dir("nope"), target: dir("dst") },
      { source: dir("src"), target: dir("src", "file.txt") },
    ]);
    assert.match(a.problems[0], /^Source has to be an absolute path/);
    assert.match(b.problems[0], /^Source folder does not exist/);
    assert.match(c.problems[0], /^Destination is a file, not a folder/);
  });

  it("overlap blocks the entry, also through a symlink", () => {
    const [a, b, c, d] = preflight([
      { source: dir("src"), target: dir("src") },
      { source: dir("src", "inner"), target: dir("src") },
      { source: dir("src"), target: dir("src", "inner") },
      { source: dir("dst"), target: dir("dst-link") },
    ]);
    assert.deepEqual(a.problems, ["Source and destination are the same folder."]);
    assert.deepEqual(b.problems, ["Source folder is inside the destination folder."]);
    assert.deepEqual(c.problems, ["Destination folder is inside the source folder."]);
    assert.deepEqual(d.problems, ["Source and destination are the same folder."]);
  });

  it("warns about empty source only when delete is enabled", () => {
    const [a, b] = preflight([
      { source: dir("empty"), target: dir("dst"), delete: true },
      { source: dir("empty"), target: dir("dst2"), delete: false },
    ]);
    assert.equal(a.problems.length, 0);
    assert.match(a.warnings[0], /^Source folder is empty and delete is enabled/);
    assert.deepEqual(b.warnings, []);
  });

  it("warns about shared destination only when one of the entries deletes", () => {
    const noDelete = preflight([
      { source: dir("src"), target: dir("dst") },
      { source: dir("dst2"), target: dir("dst") },
    ]);
    assert.deepEqual(
      noDelete.map((r) => r.warnings.length),
      [0, 0],
    );

    const [a, b, c] = preflight([
      { source: dir("src"), target: dir("dst") },
      { source: dir("src", "inner"), target: dir("dst-link"), delete: true },
      { source: dir("src"), target: dir("dst2") },
    ]);
    assert.match(a.warnings[0], /^Same destination as entry #2 which has delete enabled/);
    assert.match(b.warnings[0], /^Same destination as entry #1\. Delete is enabled here/);
    assert.deepEqual(c.warnings, []);
  });

  it("rclone remote is not checked on disk", () => {
    assert.deepEqual(preflight([{ source: "remote:bucket/dir", target: dir("dst") }])[0].problems, []);
  });
});
