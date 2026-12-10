import { withExpect, type DraftOp } from "#src/trips/ops/apply-ops.ts";
import type { Trip } from "#src/trips/types.ts";

/**
 * Whether the newest trip already has the result of a batch: each thing
 * that the batch adds, changes or removes is the same in `newest` as in
 * `expected`. Moves are skipped, because applying a move twice does no harm.
 */
export function isAlreadyApplied(
  ops: readonly DraftOp[],
  expected: Trip,
  newest: Trip,
) {
  const probes = ops.map(probeOf).filter((probe) => probe !== null);
  return (
    probes.length > 0 &&
    probes.every(
      (probe) => thingDigest(expected, probe) === thingDigest(newest, probe),
    )
  );
}

/**
 * A probe op for `op`: `withExpect` stamps it with the digest of the thing
 * that `op` adds, changes or removes. For an add, the probe is a set op,
 * whose digest does not change when someone else moves the thing. Null for
 * a move.
 */
function probeOf(op: DraftOp): DraftOp | null {
  switch (op.op) {
    case "addDay":
      return { op: "setDay", id: op.id, fields: {} };
    case "addEvent":
      return { op: "setEvent", id: op.event.id, fields: {} };
    case "addItem":
      return { op: "setItem", id: op.item.id, fields: {} };
    case "moveDay":
    case "moveEvent":
    case "moveItem":
      return null;
    default:
      return op;
  }
}

function thingDigest(trip: Trip, probe: DraftOp) {
  const [stamped] = withExpect(trip, [probe]);
  return "expect" in stamped ? stamped.expect : undefined;
}
