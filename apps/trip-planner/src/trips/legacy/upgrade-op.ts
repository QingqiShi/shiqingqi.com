import { isJsonRecord } from "./is-json-record.ts";
import { renameKeys } from "./rename-keys.ts";
import { upgradeItem, upgradeTier } from "./upgrade-item.ts";

const OP_NAMES: Record<string, string> = {
  addMoment: "addEvent",
  setMoment: "setEvent",
  moveMoment: "moveEvent",
  removeMoment: "removeEvent",
  setStay: "setNight",
};

function upgradePlace(place: unknown): unknown {
  if (!isJsonRecord(place)) return place;
  const { list, ...rest } = renameKeys(place, { momentId: "eventId" });
  return list === undefined
    ? rest
    : { ...rest, list: list === "dining" ? "restaurants" : list };
}

function upgradeFields(op: string, fields: unknown): unknown {
  if (!isJsonRecord(fields)) return fields;
  if (op === "setDay") return renameKeys(fields, { route: "routeSummary" });
  if (op === "setStay") return renameKeys(fields, { sameAs: "sameLodgingAs" });
  if (op === "setItem") return upgradeTier(fields);
  return fields;
}

/**
 * Upgrades an op that was stored, or sent by an editor that was open, before
 * schema version 2 (see `upgradeTripDocument`): an op on a moment becomes an
 * op on an event, `setStay` becomes `setNight`, and `personId` becomes
 * `travelerId`. An op with the current names is not changed. The op keeps
 * its `expect`, which digests the thing under the old names, so an op on a
 * thing that has a renamed part gets a conflict.
 */
export function upgradeOp(op: unknown): unknown {
  if (!isJsonRecord(op)) return op;
  const name = typeof op["op"] === "string" ? op["op"] : "";
  const upgraded = renameKeys(op, { moment: "event", personId: "travelerId" });
  return {
    ...upgraded,
    op: OP_NAMES[name] ?? name,
    ...("to" in upgraded && { to: upgradePlace(upgraded["to"]) }),
    ...("item" in upgraded && { item: upgradeItem(upgraded["item"]) }),
    ...("fields" in upgraded && {
      fields: upgradeFields(name, upgraded["fields"]),
    }),
  };
}
