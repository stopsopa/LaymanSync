import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { planRepaint } from "./logWindow.ts";

describe("planRepaint", () => {
  it("first paint", () => {
    assert.deepEqual(planRepaint({ first: 0, end: 0 }, 0, 5), {
      clear: false,
      removeFromTop: 0,
      appendFrom: 0,
      appendTo: 5,
    });
  });

  it("new lines, nothing dropped", () => {
    assert.deepEqual(planRepaint({ first: 0, end: 5 }, 0, 8), {
      clear: false,
      removeFromTop: 0,
      appendFrom: 5,
      appendTo: 8,
    });
  });

  it("nothing new", () => {
    assert.deepEqual(planRepaint({ first: 0, end: 5 }, 0, 5), {
      clear: false,
      removeFromTop: 0,
      appendFrom: 5,
      appendTo: 5,
    });
  });

  it("some rendered lines were dropped", () => {
    // rendered 100..2100, the store now holds 300..2300
    assert.deepEqual(planRepaint({ first: 100, end: 2100 }, 300, 2000), {
      clear: false,
      removeFromTop: 200,
      appendFrom: 2100,
      appendTo: 2300,
    });
  });

  it("everything rendered was dropped: more lines than the store keeps arrived between two repaints", () => {
    // rendered 0..500, the store now holds 3000..5000 (the bug of the first version: it asked the store for line 500)
    const plan = planRepaint({ first: 0, end: 500 }, 3000, 2000);
    assert.deepEqual(plan, { clear: true, removeFromTop: 0, appendFrom: 3000, appendTo: 5000 });
    assert.ok(plan.appendFrom >= 3000, "never a line the store does not have any more");
  });

  it("exactly at the border: the last rendered line is the last dropped one", () => {
    assert.deepEqual(planRepaint({ first: 0, end: 2000 }, 2000, 2000), {
      clear: true,
      removeFromTop: 0,
      appendFrom: 2000,
      appendTo: 4000,
    });
  });

  it("for every state the appended lines exist in the store", () => {
    for (const [first, end, dropped, length] of [
      [0, 0, 0, 0],
      [0, 10, 0, 10],
      [0, 10, 5, 20],
      [0, 10, 10, 20],
      [0, 10, 11, 20],
      [50, 60, 1000, 2000],
    ]) {
      const plan = planRepaint({ first, end }, dropped, length);
      assert.ok(
        plan.appendFrom >= dropped && plan.appendTo === dropped + length && plan.appendFrom <= plan.appendTo,
        JSON.stringify({ first, end, dropped, length, plan }),
      );
    }
  });
});
