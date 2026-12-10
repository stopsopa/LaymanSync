import { describe, it, before, after } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";

import generateRcloneParams, { generateRcloneParamsStrings } from "./generateRcloneParams.js";

/**
 * /bin/bash ts.sh --test electron/src/tools/generateRcloneParams.test.ts
 */
describe("generateRcloneParams", () => {
  let tmpSource: string;
  let tmpDest: string;
  const tmpBase = path.join(process.cwd(), ".tmp_test_rclone");

  before(() => {
    if (!fs.existsSync(tmpBase)) {
      fs.mkdirSync(tmpBase, { recursive: true });
    }
    tmpSource = fs.mkdtempSync(path.join(tmpBase, "source-"));
    tmpDest = fs.mkdtempSync(path.join(tmpBase, "dest-"));
  });

  after(() => {
    fs.rmSync(tmpBase, { recursive: true, force: true });
  });

  it("should generate rclone copy params when delete is false", () => {
    const params = {
      delete: false as const,
      source: tmpSource,
      target: tmpDest,
    };

    const result = generateRcloneParams(params);

    assert.deepStrictEqual(result, [
      "copy",
      ["-v", "--transfers", "4", "--fast-list", "--stats=1s", "--stats-one-line"],
      tmpSource,
      tmpDest,
    ]);
  });

  it("should generate rclone sync params when delete is true", () => {
    const params = {
      delete: true as const,
      source: tmpSource,
      target: tmpDest,
    };

    const result = generateRcloneParams(params);

    assert.deepStrictEqual(result, [
      "sync",
      ["-v", "--transfers", "4", "--fast-list", "--stats=1s", "--stats-one-line"],
      tmpSource,
      tmpDest,
    ]);
  });

  it("should generate string/array version for execution", () => {
    const args = generateRcloneParamsStrings({
      delete: false,
      source: tmpSource,
      target: tmpDest,
    });

    assert.equal(args, `copy -v --transfers 4 --fast-list --stats=1s --stats-one-line '${tmpSource}' '${tmpDest}'`);
  });

  it("should handle paths with special characters correctly in string version", () => {
    // We can't easily create a path with quotes on all OSs, but we can mock or use spaces
    const spaceSource = path.join(tmpBase, "source with space");
    const spaceDest = path.join(tmpBase, "dest with space");
    fs.mkdirSync(spaceSource);
    fs.mkdirSync(spaceDest);

    const args = generateRcloneParamsStrings({
      delete: true,
      source: spaceSource,
      target: spaceDest,
    });

    assert.equal(
      args,
      `sync -v --transfers 4 --fast-list --stats=1s --stats-one-line '${spaceSource}' '${spaceDest}'`,
    );
  });

  it("should throw error if source directory does not exist", () => {
    assert.throws(() => {
      generateRcloneParams({
        delete: false,
        source: "/non/existent/path/at/all",
        target: tmpDest,
      });
    }, /ENOENT: no such file or directory/);
  });

  it("should throw error if destination directory does not exist", () => {
    const nonExistentDest = path.join(tmpBase, "non-existent-dest");
    assert.throws(() => {
      generateRcloneParams({
        delete: false,
        source: tmpSource,
        target: nonExistentDest,
      });
    }, /ENOENT: no such file or directory/);
  });

  it("should throw error if path is not absolute", () => {
    assert.throws(() => {
      generateRcloneParams({
        delete: false,
        source: "./relative/path",
        target: tmpDest,
      });
    }, /generateRcloneParams\.ts error: Source path has to be absolute: \.\/relative\/path/);
  });

  it("should throw error if destination exists but is not a directory (e.g. it is a file)", () => {
    const filePath = path.join(tmpBase, "actually-a-file.txt");
    fs.writeFileSync(filePath, "hello");

    assert.throws(() => {
      generateRcloneParams({
        delete: false,
        source: tmpSource,
        target: filePath,
      });
    }, /generateRcloneParams\.ts error: Destination path exists but is not a directory/);
  });

  it("should return remote path as is (no local validation)", () => {
    const remotePath = "remote:bucket/path";
    const result = generateRcloneParams({
      delete: false,
      source: remotePath,
      target: tmpDest,
    });
    assert.strictEqual(result[2], remotePath);

    const result2 = generateRcloneParams({
      delete: false,
      source: tmpSource,
      target: remotePath,
    });
    assert.strictEqual(result2[3], remotePath);
  });

  it("windows drive paths are validated like any local path, not skipped as a remote (SC-11)", () => {
    for (const source of ["C:\\nope\\dir", "c:/nope/dir", "\\\\server\\share\\dir"]) {
      assert.throws(
        () => generateRcloneParams({ delete: false, source, target: tmpDest }),
        /generateRcloneParams\.ts error: ENOENT/,
        source,
      );
    }
    assert.throws(() => generateRcloneParams({ delete: false, source: tmpSource, target: "D:\\nope" }), /ENOENT/);
  });

  it("rclone remote is returned as it is, without checks", () => {
    const [, , source] = generateRcloneParams({ delete: false, source: "remote:bucket/path", target: tmpDest });
    assert.equal(source, "remote:bucket/path");
  });
});
