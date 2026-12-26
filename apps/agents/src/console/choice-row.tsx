"use client";

import type { Label } from "@tuja/agent-harness/types";
import { useLocale } from "@tuja/i18n/use-locale";
import { Select } from "@tuja/ui/components/select";
import { SettingRow } from "@tuja/ui/components/setting-row";
import { Text } from "@tuja/ui/components/text";
import type { EditablePart } from "./editable-part.ts";
import { settingLabel } from "./setting-label.ts";
import { useDraft } from "./use-draft.ts";

/** A setting with a list of values, such as the model. One with a single value only shows it. */
export function ChoiceRow({
  part,
  label,
  options,
}: {
  part: EditablePart;
  label: Label;
  options: readonly string[];
}) {
  const locale = useLocale();
  const [value, setValue] = useDraft(part);
  const labelOf = (option: string) =>
    settingLabel(part.key, option)?.[locale] ?? option;
  return (
    <SettingRow
      label={label[locale]}
      control={
        options.length === 1 ? (
          <Text tone="muted">{labelOf(value)}</Text>
        ) : (
          <Select
            size="sm"
            value={value}
            onChange={(event) => {
              setValue(event.target.value);
            }}
            options={options.map((option) => ({
              value: option,
              label: labelOf(option),
            }))}
          />
        )
      }
    />
  );
}
