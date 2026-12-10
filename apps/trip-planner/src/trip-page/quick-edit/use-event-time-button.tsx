import { PencilSimpleIcon } from "@phosphor-icons/react/dist/ssr/PencilSimple";
import { t } from "@tuja/i18n";
import { Button } from "@tuja/ui/components/button";
import type { ReactNode } from "react";
import type { EventTime } from "#src/trips/types.ts";
import { useTimeLabel } from "../use-time-label.ts";
import { useQuickEdit } from "./quick-edit-context.ts";

/**
 * The button at the end of the heading of an event that changes its time, or
 * undefined for a user who cannot change the trip, so that the slot of the
 * heading stays empty.
 */
export function useEventTimeButton(id: string, time: EventTime): ReactNode {
  const quickEdit = useQuickEdit();
  const timeLabel = useTimeLabel();
  const label = t({ en: "Change the time, {time}", zh: "修改时间，{time}" });
  if (!quickEdit) return undefined;
  return (
    <Button
      look="ghost"
      size="sm"
      bleed="end"
      icon={<PencilSimpleIcon weight="bold" />}
      aria-label={label.replace("{time}", timeLabel(time))}
      onClick={() => {
        quickEdit.open({ kind: "event", id });
      }}
    />
  );
}
