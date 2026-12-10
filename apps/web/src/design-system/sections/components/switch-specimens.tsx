"use client";

import { t } from "@tuja/i18n";
import { Switch, type SwitchState } from "@tuja/ui/components/switch";
import { cluster } from "@tuja/ui/primitives/stack.stylex";
import { useState, type ComponentProps } from "react";
import { StateReadout } from "#src/design-system/specimen-section.tsx";

export function SpecimenSwitch({
  initial = "off",
  disabled,
  effect,
  label,
}: {
  initial?: SwitchState;
  disabled?: boolean;
  effect?: ComponentProps<typeof Switch>["effect"];
  label: string;
}) {
  const [state, setState] = useState<SwitchState>(initial);
  return (
    <Switch
      value={state}
      onChange={setState}
      disabled={disabled}
      effect={effect}
      aria-label={label}
    />
  );
}

export function LiveSwitch() {
  const [state, setState] = useState<SwitchState>("off");
  const label = {
    off: t({ en: "Off", zh: "关闭" }),
    on: t({ en: "On", zh: "开启" }),
    indeterminate: t({ en: "Indeterminate", zh: "未定" }),
  }[state];
  return (
    <div css={cluster.item}>
      <Switch
        value={state}
        onChange={setState}
        aria-label={t({ en: "Demo toggle", zh: "演示开关" })}
      />
      <StateReadout label={t({ en: "onChange →", zh: "onChange →" })}>
        {label}
      </StateReadout>
    </div>
  );
}
