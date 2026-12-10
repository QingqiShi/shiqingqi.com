"use client";

import { t } from "@tuja/i18n";
import { Sheet } from "@tuja/ui/components/sheet";
import { Text } from "@tuja/ui/components/text";
import { Fragment, type ReactNode } from "react";
import { findItem, findEvent } from "#src/trips/ops/find-item.ts";
import { itemName } from "#src/trips/ops/item-name.ts";
import { TripText } from "../trip-text.tsx";
import { EventTimePanel } from "./event-time-panel.tsx";
import { ItemPanel } from "./item-panel.tsx";
import {
  type QuickEditTarget,
  useGoneMessage,
  useQuickEdit,
} from "./quick-edit-context.ts";
import { TripDetailsPanel } from "./trip-details-panel.tsx";

/** The title and the controls of the sheet for a thing, from the trip as it is now. */
function useSheetParts(target: QuickEditTarget | null): {
  title: ReactNode;
  body: ReactNode;
} {
  const quickEdit = useQuickEdit();
  const goneTitle = t({ en: "Not in the trip", zh: "不在行程中" });
  const goneBody = useGoneMessage();
  const eventTitle = t({ en: "Change the time", zh: "修改时间" });
  const tripTitle = t({ en: "Trip details", zh: "行程信息" });
  const gone = {
    title: goneTitle,
    body: <Text tone="muted">{goneBody}</Text>,
  };
  if (!quickEdit || !target) return gone;

  if (target.kind === "trip") {
    return {
      title: tripTitle,
      body: <TripDetailsPanel quickEdit={quickEdit} />,
    };
  }
  if (target.kind === "event") {
    const found = findEvent(quickEdit.trip, target.id);
    if (!found) return gone;
    return {
      title: eventTitle,
      body: <EventTimePanel quickEdit={quickEdit} event={found.event} />,
    };
  }
  const found = findItem(quickEdit.trip, target.id);
  if (!found) return gone;
  return {
    title: <TripText>{itemName(found.item)}</TripText>,
    body: <ItemPanel quickEdit={quickEdit} found={found} />,
  };
}

/** The one sheet of the quick changes of the trip page. */
export function QuickEditSheet({
  target,
  openCount,
  isOpen,
  onClose,
}: {
  target: QuickEditTarget | null;
  /** How many times the sheet opened. Each opening starts its panel fresh. */
  openCount: number;
  isOpen: boolean;
  onClose: () => void;
}) {
  const { title, body } = useSheetParts(target);
  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      closeLabel={t({ en: "Close", zh: "关闭" })}
    >
      <Fragment key={openCount}>{body}</Fragment>
    </Sheet>
  );
}
