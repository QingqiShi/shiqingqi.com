"use client";

import * as stylex from "@stylexjs/stylex";
import { Checkbox } from "@tuja/ui/components/checkbox";
import { a11y } from "@tuja/ui/primitives/a11y.stylex";
import { typeRole } from "@tuja/ui/primitives/type.stylex";

/**
 * A checkbox with no visible label. A tap around the box counts as a tap on the
 * box, because the box alone is too small for a finger.
 */
export function TickBox({
  label,
  checked,
  readOnly = false,
  look,
  autoFocus = false,
  onChange,
}: {
  label: string;
  checked: boolean;
  /**
   * `"done"`: the box marks a to-do as done, so when ticked it fades like a done
   * title. `"selection"`: the box selects a row for an action.
   */
  look?: "done" | "selection";
  /** Shows the state without a box and without a way to change it: a dot when open, a check mark when done. */
  readOnly?: boolean;
  autoFocus?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div
      css={[
        styles.box,
        readOnly ? [typeRole.body, styles.titleLine] : a11y.touchTarget,
      ]}
      onClick={(event) => {
        if (!readOnly && event.target === event.currentTarget) {
          onChange(!checked);
        }
      }}
    >
      <Checkbox
        label={label}
        labelHidden
        checked={checked}
        readOnly={readOnly}
        look={look}
        autoFocus={autoFocus}
        onChange={(event) => {
          onChange(event.target.checked);
        }}
      />
    </div>
  );
}

const styles = stylex.create({
  box: {
    display: "flex",
    flexShrink: 0,
  },
  // The read-only mark is centred on the title's first line, so that its dot
  // sits at the middle height of the title's lowercase letters.
  titleLine: {
    alignItems: "center",
    blockSize: "1lh",
  },
});
