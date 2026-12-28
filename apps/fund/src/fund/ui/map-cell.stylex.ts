import * as stylex from "@stylexjs/stylex";
import { pointer } from "@tuja/ui/breakpoints.stylex";
import { color } from "@tuja/ui/color.stylex";
import { border } from "@tuja/ui/tokens.stylex";

/** Where a step stands in a `MapGrid`. */
export const cellPlace = stylex.create({
  at: (row: string, column: string) => ({
    gridRowStart: row,
    gridColumnStart: column,
  }),
  conclusion: (row: string) => ({
    gridRowStart: row,
    gridColumnStart: "1",
    gridColumnEnd: "-1",
  }),
});

/** The fill of a step, by which way it pushes, and the colour of the small words on it. */
export const cellFill = stylex.create({
  up: {
    color: color.infoText,
    backgroundColor: {
      default: color.infoSubtle,
      ":hover": {
        default: null,
        [pointer.canHover]: `color-mix(in srgb, ${color.info} 22%, transparent)`,
      },
      ":active": {
        default: `color-mix(in srgb, ${color.info} 22%, transparent)`,
        [pointer.canHover]: `color-mix(in srgb, ${color.info} 22%, transparent)`,
      },
    },
  },
  down: {
    color: color.destructiveText,
    backgroundColor: {
      default: color.destructiveSubtle,
      ":hover": {
        default: null,
        [pointer.canHover]: `color-mix(in srgb, ${color.destructive} 22%, transparent)`,
      },
      ":active": {
        default: `color-mix(in srgb, ${color.destructive} 22%, transparent)`,
        [pointer.canHover]: `color-mix(in srgb, ${color.destructive} 22%, transparent)`,
      },
    },
  },
  mixed: {
    color: color.mutedForeground,
    backgroundColor: {
      default: color.muted,
      ":hover": {
        default: null,
        [pointer.canHover]: `color-mix(in srgb, ${color.foreground} 14%, ${color.background})`,
      },
      ":active": {
        default: `color-mix(in srgb, ${color.foreground} 14%, ${color.background})`,
        [pointer.canHover]: `color-mix(in srgb, ${color.foreground} 14%, ${color.background})`,
      },
    },
  },
  weakest: {
    color: color.warningText,
    backgroundColor: {
      default: color.warningSubtle,
      ":hover": {
        default: null,
        [pointer.canHover]: `color-mix(in srgb, ${color.warning} 24%, transparent)`,
      },
      ":active": {
        default: `color-mix(in srgb, ${color.warning} 24%, transparent)`,
        [pointer.canHover]: `color-mix(in srgb, ${color.warning} 24%, transparent)`,
      },
    },
    borderWidth: border.size_1,
    borderStyle: "dashed",
    borderColor: color.warning,
  },
});

/** The same colours for a small mark without words. */
export const markFill = stylex.create({
  up: {
    backgroundColor: `color-mix(in srgb, ${color.info} 38%, ${color.background})`,
  },
  down: {
    backgroundColor: `color-mix(in srgb, ${color.destructive} 38%, ${color.background})`,
  },
  mixed: {
    backgroundColor: `color-mix(in srgb, ${color.foreground} 20%, ${color.background})`,
  },
  weakest: {
    backgroundColor: color.warningSubtle,
    borderWidth: border.size_1,
    borderStyle: "dashed",
    borderColor: color.warning,
  },
  weakestLink: {
    blockSize: 0,
    borderBlockStartWidth: border.size_2,
    borderBlockStartStyle: "dashed",
    borderBlockStartColor: color.warning,
  },
});
