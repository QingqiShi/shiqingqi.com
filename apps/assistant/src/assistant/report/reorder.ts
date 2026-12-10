/**
 * The items, with the listed ones put in the order of `ids`. They fill the
 * places that the listed items held. Other items stay where they are, and an id
 * that matches no item is ignored.
 */
export function reorder<Item extends { id: string }>(
  items: readonly Item[],
  ids: readonly string[],
): Item[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const inOrder = ids.flatMap((id) => byId.get(id) ?? []).values();
  const listed = new Set(ids);
  return items.map((item) =>
    listed.has(item.id) ? (inOrder.next().value ?? item) : item,
  );
}

/**
 * The ids from place `from` to place `to` of a list, in their order after the
 * item at `from` moves to `to`. Only these ids change place.
 */
export function spanOfMove(ids: readonly string[], from: number, to: number) {
  const moved = ids.toSpliced(from, 1).toSpliced(to, 0, ids[from]);
  return moved.slice(Math.min(from, to), Math.max(from, to) + 1);
}

/**
 * The new position of each row. The listed ids take, in their order, the
 * positions that the listed rows hold now. Rows that are not listed keep their
 * position. A row that waited for its lock can have a new position that the
 * order of `rows` does not show, so this sorts by position itself. Call it
 * after the lock.
 */
export function placesInOrder(
  rows: readonly { id: string; position: number }[],
  ids: readonly string[],
) {
  const byPosition = rows.toSorted((a, b) => a.position - b.position);
  return reorder(byPosition, ids).map(({ id }, index) => ({
    id,
    position: byPosition[index].position,
  }));
}
