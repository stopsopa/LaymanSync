/**
 * Pure helper for row reordering.
 * Returns a new list with the element moved from index `from` to index `to`,
 * or null when there is nothing valid to do (non-integer / out-of-range index, same index).
 * Returning null (instead of a damaged list) guarantees the config file is never written with garbage.
 */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] | null {
  const valid = (i: number) => Number.isInteger(i) && i >= 0 && i < list.length;
  if (!valid(from) || !valid(to) || from === to) return null;
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}
