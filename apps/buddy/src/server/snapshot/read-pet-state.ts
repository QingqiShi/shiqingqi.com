import type { PublicPetState } from "#src/pet/types.ts";
import { careKeys, countersOf } from "../care/care-keys.ts";
import { PUBLIC_ID_PATTERN } from "../public-id-pattern.ts";
import { buddyKeys } from "../store/buddy-keys.ts";
import type { BuddyKv } from "../store/types.ts";
import { combineSnapshots, type MacsState } from "./combine-snapshots.ts";
import { parseSnapshot, type MacSnapshot } from "./parse-snapshot.ts";

type ReadOptions = {
  includePrivate?: boolean;
  excludeMac?: string;
  withPageCare?: boolean;
};

/**
 * The state of the account `publicId`. A GET of the key that says the page is
 * public comes first; only a public page (or the owner's own read) then reads
 * the Macs and their snapshots. Null when no account has the public id or when its
 * page is private, and both take the same single read, so that a private
 * account answers as a public id that nobody has. `includePrivate` is for the
 * page's owner, whose account the caller knows exists. `excludeMac`
 * leaves one Mac's snapshot out: what the account's other Macs add up to.
 * `withPageCare` also reads the page's care counts, in the MGET of the
 * snapshots.
 */
export async function readPetState(
  kv: BuddyKv,
  publicId: string,
  options: ReadOptions & { withPageCare: true },
): Promise<PublicPetState | null>;
export async function readPetState(
  kv: BuddyKv,
  publicId: string,
  options?: ReadOptions,
): Promise<MacsState | null>;
export async function readPetState(
  kv: BuddyKv,
  publicId: string,
  {
    includePrivate = false,
    excludeMac,
    withPageCare = false,
  }: ReadOptions = {},
): Promise<MacsState | PublicPetState | null> {
  if (!PUBLIC_ID_PATTERN.test(publicId)) return null;
  if (
    !includePrivate &&
    (await kv.get(buddyKeys.publicAccount(publicId))) === null
  ) {
    return null;
  }
  const macs = (await kv.setMembers(buddyKeys.accountMacs(publicId)))
    .filter((mac) => mac !== excludeMac)
    .sort();
  const extraKeys = withPageCare ? careKeys(publicId) : [];
  const keys = [...extraKeys, ...macs.map(buddyKeys.macSnapshot)];
  const values = keys.length === 0 ? [] : await kv.getMany(keys);
  const snapshots = values
    .slice(extraKeys.length)
    .map((value) => parseSnapshot(value))
    .filter((snapshot): snapshot is MacSnapshot => snapshot !== null);
  const state = combineSnapshots(publicId, snapshots);
  return withPageCare
    ? { ...state, pageCare: countersOf(values.slice(0, extraKeys.length)) }
    : state;
}
