import { t } from "@tuja/i18n";
import type { RoomSeat } from "../views/load-live-record.ts";
import { shortName } from "./short-name.ts";

/** A name short enough to stand under a seat of the room: the role of a fixed seat, an analyst's short name. */
export function useSeatLabel(): (seat: RoomSeat) => string {
  const pm = t({ en: "Portfolio manager", zh: "基金经理" });
  const risk = t({ en: "Risk officer", zh: "风控官" });
  return (seat) =>
    seat.role === "pm"
      ? pm
      : seat.role === "risk"
        ? risk
        : shortName(seat.name);
}
