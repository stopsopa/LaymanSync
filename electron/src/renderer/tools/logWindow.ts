/**
 * What a repaint of the log has to do, in numbers of lines. Pure, unit tested in logWindow.test.ts.
 *
 * Lines are numbered from the first line the entry ever produced.
 *   rendered  lines [first, end) are in the DOM now
 *   log       the store holds lines [dropped, dropped + length)
 */
export type Rendered = { first: number; end: number };

export type RepaintPlan = {
  // nothing of what is rendered is still in the store: remove all rendered lines
  clear: boolean;
  // otherwise: how many lines to remove from the top
  removeFromTop: number;
  // append the lines [appendFrom, appendTo) - as indexes into the array of the store: subtract `dropped`
  appendFrom: number;
  appendTo: number;
};

export function planRepaint(rendered: Rendered, dropped: number, length: number): RepaintPlan {
  const total = dropped + length;

  // The store moved past everything which is rendered: more lines than it keeps arrived since the
  // last repaint (a fast copy of many files, or a window in the background whose timers are slowed down).
  // Without this case the lines between `end` and `dropped` would be looked up in the store, where they are not any more.
  if (rendered.end <= dropped) {
    return { clear: rendered.end > rendered.first, removeFromTop: 0, appendFrom: dropped, appendTo: total };
  }

  return {
    clear: false,
    removeFromTop: Math.max(0, dropped - rendered.first),
    appendFrom: Math.min(rendered.end, total),
    appendTo: total,
  };
}
