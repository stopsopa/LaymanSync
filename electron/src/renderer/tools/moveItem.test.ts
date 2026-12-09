import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { moveItem } from "./moveItem.ts";

describe("moveItem", () => {
  it("moves an element forward and backward", () => {
    assert.deepEqual(moveItem([1, 2, 3], 0, 2), [2, 3, 1]);
    assert.deepEqual(moveItem([1, 2, 3], 2, 0), [3, 1, 2]);
    assert.deepEqual(moveItem([1, 2, 3], 0, 1), [2, 1, 3]);
  });

  it("does not mutate the input", () => {
    const input = [1, 2, 3];
    moveItem(input, 0, 2);
    assert.deepEqual(input, [1, 2, 3]);
  });

  it("returns null for NaN (folder dropped on a card - SC-01)", () => {
    assert.equal(moveItem([1, 2, 3], NaN, 1), null);
    assert.equal(moveItem([1, 2, 3], 1, NaN), null);
  });

  it("returns null for out of range, fractional and same indexes", () => {
    assert.equal(moveItem([1, 2, 3], -1, 1), null);
    assert.equal(moveItem([1, 2, 3], 3, 1), null);
    assert.equal(moveItem([1, 2, 3], 1, 3), null);
    assert.equal(moveItem([1, 2, 3], 0.5, 1), null);
    assert.equal(moveItem([1, 2, 3], 1, 1), null);
    assert.equal(moveItem([], 0, 0), null);
  });
});
