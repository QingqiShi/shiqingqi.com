import type { Draft, DraftRows } from "./types.ts";

/** The row of `draft` when it is of `kind`. */
export function draftRow<K extends Draft["kind"]>(
  draft: Draft | null,
  kind: K,
): DraftRows[K] | null {
  const isKind = (
    given: Draft,
  ): given is Draft & { kind: K; row: DraftRows[K] } => given.kind === kind;
  return draft !== null && isKind(draft) ? draft.row : null;
}
