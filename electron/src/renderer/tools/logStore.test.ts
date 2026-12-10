import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { LogStore } from "./logStore.ts";

describe("LogStore", () => {
  it("splits chunks into lines and keeps entries apart", () => {
    const store = new LogStore(100);
    store.append(0, "a\nb");
    store.append(0, "c");
    store.append(1, "x");
    assert.deepEqual(store.get(0).lines, ["a", "b", "c"]);
    assert.deepEqual(store.get(1).lines, ["x"]);
    assert.deepEqual(store.get(7).lines, []);
    assert.equal(store.total(0), 3);
    assert.equal(store.total(7), 0);
  });

  it("keeps only the last lines and counts the dropped ones", () => {
    const store = new LogStore(10);
    for (let i = 1; i <= 35; i++) store.append(0, `line ${i}`);
    const log = store.get(0);
    assert.equal(log.lines.length, 10);
    assert.equal(log.lines[0], "line 26");
    assert.equal(log.lines[9], "line 35");
    assert.equal(log.dropped, 25);
    assert.equal(store.total(0), 35);
  });

  it("never holds much more than the limit, also between reads", () => {
    const store = new LogStore(100);
    let most = 0;
    for (let i = 0; i < 5000; i++) {
      store.append(0, `line ${i}`);
      // the internal array is what get() returns before its own trim: read the length through total - dropped
      most = Math.max(
        most,
        store.total(0) - (store as unknown as { entries: Map<number, { dropped: number }> }).entries.get(0)!.dropped,
      );
    }
    assert.ok(most <= 111, `held ${most} lines with the limit of 100`);
  });

  it("one huge chunk is cut too", () => {
    const store = new LogStore(10);
    store.append(0, Array.from({ length: 500 }, (_, i) => `l${i}`).join("\n"));
    assert.equal(store.get(0).lines.length, 10);
    assert.equal(store.get(0).dropped, 490);
  });

  it("notifies only the listeners of the changed entry, until they unsubscribe", () => {
    const store = new LogStore();
    let zero = 0;
    let one = 0;
    const off = store.subscribe(0, () => zero++);
    store.subscribe(1, () => one++);
    store.append(0, "a");
    store.append(0, "b");
    assert.deepEqual([zero, one], [2, 0]);
    off();
    store.append(0, "c");
    assert.deepEqual([zero, one], [2, 0]);
  });

  it("clear forgets everything and notifies", () => {
    const store = new LogStore();
    let calls = 0;
    store.subscribe(0, () => calls++);
    store.append(0, "a");
    store.clear();
    assert.equal(calls, 2);
    assert.equal(store.total(0), 0);
    assert.deepEqual(store.get(0).lines, []);
  });

  it("counts deleted files and directories of the whole run, also of the lines which were dropped", () => {
    const store = new LogStore(5);
    for (let i = 0; i < 30; i++) store.append(0, `2026/12/10 04:30:17 INFO  : f${i}.txt: Deleted`);
    store.append(
      0,
      "2026/12/10 04:30:17 INFO  : olddir: Removing directory\n2026/12/10 04:30:17 INFO  : keep.txt: Copied (new)",
    );
    const log = store.get(0);
    assert.equal(log.lines.length, 5);
    assert.equal(log.deletedFiles, 30);
    assert.equal(log.deletedDirectories, 1);
    const before = store.getGeneration();
    store.clear();
    assert.equal(store.get(0).deletedFiles, 0);
    assert.equal(store.getGeneration(), before + 1);
  });
});
