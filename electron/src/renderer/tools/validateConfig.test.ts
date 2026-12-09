import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { validateConfig } from "./validateConfig.ts";

const reason = (raw: unknown) => {
  const r = validateConfig(raw);
  return r.ok ? null : r.reason;
};

describe("validateConfig", () => {
  it("treats null / undefined as an empty config", () => {
    assert.deepEqual(validateConfig(null), { ok: true, data: [] });
    assert.deepEqual(validateConfig(undefined), { ok: true, data: [] });
  });

  it("accepts valid configs, including partial entries and extra keys", () => {
    const data = [{ source: "/a", target: "/b", delete: true }, { source: "" }, {}, { target: "/c", note: "x" }];
    assert.deepEqual(validateConfig(data), { ok: true, data });
    assert.deepEqual(validateConfig([]), { ok: true, data: [] });
  });

  it("rejects anything that is not an array", () => {
    for (const raw of [{}, { name: "laymansyncbulk" }, "text", 5, true]) {
      assert.equal(reason(raw), "Config must be a JSON array of entries.");
    }
  });

  it("rejects non-object entries", () => {
    assert.equal(reason([null]), "Entry 1 is not an object.");
    assert.equal(reason([{}, "x"]), "Entry 2 is not an object.");
    assert.equal(reason([[]]), "Entry 1 is not an object.");
    assert.equal(reason([1, 2, 3]), "Entry 1 is not an object.");
  });

  it("rejects wrong field types", () => {
    assert.equal(reason([{ source: 1 }]), 'Entry 1: "source" must be a string.');
    assert.equal(reason([{ source: "/a", target: null }]), 'Entry 1: "target" must be a string.');
    assert.equal(reason([{}, { delete: "yes" }]), 'Entry 2: "delete" must be true or false.');
  });
});
