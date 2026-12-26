"use client";

import { OFF } from "@tuja/agent-harness/harness-keys";
import { SettingRow } from "@tuja/ui/components/setting-row";
import { Switch } from "@tuja/ui/components/switch";
import type { EditablePart } from "./editable-part.ts";
import { ON } from "./setting-label.ts";
import { useDraft } from "./use-draft.ts";

/** The switch that takes a tool or a skill away from the agent. */
export function EnabledRow({
  part,
  label,
}: {
  part: EditablePart;
  label: string;
}) {
  const [value, setValue] = useDraft(part);
  return (
    <SettingRow
      label={label}
      control={
        <Switch
          value={value === OFF ? "off" : "on"}
          onChange={(next) => {
            setValue(next === "on" ? ON : OFF);
          }}
        />
      }
    />
  );
}
