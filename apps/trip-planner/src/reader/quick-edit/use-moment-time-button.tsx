import { PencilSimpleIcon } from "@phosphor-icons/react/dist/ssr/PencilSimple";
import { t } from "@tuja/i18n";
import { Button } from "@tuja/ui/components/button";
import type { ReactNode } from "react";
import type { MomentTime } from "#src/trips/types.ts";
import { useTimeLabel } from "../use-time-label.ts";
import { useQuickEdit } from "./quick-edit-context.ts";

/**
 * The button at the end of the heading of a moment that changes its time, or
 * undefined for a person who cannot change the trip, so that the slot of the
 * heading stays empty.
 */
export function useMomentTimeButton(id: string, time: MomentTime): ReactNode {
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
        quickEdit.open({ kind: "moment", id });
      }}
    />
  );
}
