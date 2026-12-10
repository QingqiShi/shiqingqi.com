"use client";

import { t } from "@tuja/i18n";
import { Button } from "@tuja/ui/components/button";
import { FormFooter } from "@tuja/ui/components/form-footer";
import { TimeField } from "@tuja/ui/components/time-field";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { useState } from "react";
import type { TripEvent, EventTime } from "#src/trips/types.ts";
import { eventMinutes } from "../day-timeline/event-minutes.ts";
import type { QuickEdit } from "./quick-edit-context.ts";

/** The `HH:MM` clock time of an event time: a part of the day gives the time it stands for, and a backup plan gives an empty string. */
function clockOf(time: EventTime): string {
  if (time === "backup") return "";
  const minutes = eventMinutes(time);
  const two = (value: number) => String(value).padStart(2, "0");
  return `${two(Math.floor(minutes / 60))}:${two(minutes % 60)}`;
}

/**
 * A new clock time for an event. It saves when the user presses Done, not at
 * each change of the picker, and only when the time differs from the one the
 * panel opened with, so that Done cannot write over a newer time that someone
 * else saved.
 */
export function EventTimePanel({
  quickEdit,
  event,
}: {
  quickEdit: QuickEdit;
  event: TripEvent;
}) {
  const [opened] = useState(() => clockOf(event.time));
  const [clock, setClock] = useState(opened);
  const message = t({ en: "Time changed to {time}", zh: "时间已改为 {time}" });
  return (
    <form
      css={stack.group}
      noValidate
      onSubmit={(submit) => {
        submit.preventDefault();
        if (clock === "") return;
        const isChanged =
          clock === opened ||
          quickEdit.change(
            [{ op: "setEvent", id: event.id, fields: { time: clock } }],
            message.replace("{time}", clock),
          );
        if (isChanged) quickEdit.close();
      }}
    >
      <TimeField
        label={t({ en: "Time", zh: "时间" })}
        autoFocus
        value={clock}
        onValueChange={setClock}
      />
      <FormFooter>
        <Button type="submit" look="primary" disabled={clock === ""}>
          {t({ en: "Done", zh: "完成" })}
        </Button>
      </FormFooter>
    </form>
  );
}
