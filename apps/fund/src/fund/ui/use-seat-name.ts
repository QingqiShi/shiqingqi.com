import { t } from "@tuja/i18n";
import type { SeatNames } from "../views/load-seat-names.ts";

/**
 * The name to show for a speaker or an author: the seat's name from the
 * roster, plain words for the platform and the owner, and the id itself for
 * a seat that is no longer on the roster.
 */
export function useSeatName(names: SeatNames): (id: string) => string {
  const platform = t({ en: "The platform", zh: "平台" });
  const owner = t({ en: "You", zh: "你" });
  return (id) => {
    if (Object.hasOwn(names, id)) return names[id];
    if (id === "platform") return platform;
    if (id === "owner") return owner;
    return id;
  };
}
