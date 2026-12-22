"use client";

import * as stylex from "@stylexjs/stylex";
import { color } from "@tuja/ui/color.stylex";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import { flex } from "@tuja/ui/primitives/flex.stylex";
import { typeModifier, typeRole } from "@tuja/ui/primitives/type.stylex";
import { border, font } from "@tuja/ui/tokens.stylex";
import { Fragment } from "react";

const styles = stylex.create({
  chain: { minBlockSize: "2.25rem" },
  step: {
    flexShrink: 0,
    fontWeight: font.weight_6,
    color: color.primaryForeground,
    backgroundColor: color.primary,
  },
  large: { inlineSize: "2.25rem", blockSize: "2.25rem" },
  medium: { inlineSize: "1.625rem", blockSize: "1.625rem" },
  small: { inlineSize: "1.375rem", blockSize: "1.375rem" },
  weak: {
    transform: "scale(1.12)",
    borderWidth: border.size_2,
    borderStyle: "dashed",
    borderColor: color.warning,
    color: color.warningText,
    backgroundColor: color.warningSubtle,
  },
  joint: {
    flexGrow: 1,
    maxInlineSize: "4.5rem",
    borderBlockStartWidth: border.size_2,
    borderBlockStartStyle: "solid",
    borderBlockStartColor: color.primary,
  },
  weakJoint: {
    borderBlockStartStyle: "dashed",
    borderBlockStartColor: color.warning,
  },
});

/** The size at which this many steps, and the joints between them, fit across a phone. */
function sizeFor(steps: number): "large" | "medium" | "small" {
  return steps <= 5 ? "large" : steps <= 7 ? "medium" : "small";
}

/** The steps of a view's reasoning as the links of a chain, the weakest one drawn as weak. */
export function ChainDrawing({
  steps,
  weakest,
}: {
  steps: number;
  /** The position of the weakest step, from 1. */
  weakest: number;
}) {
  const size = sizeFor(steps);
  return (
    <span aria-hidden css={[flex.row, styles.chain]}>
      {Array.from({ length: steps }, (_, index) => index + 1).map((step) => (
        <Fragment key={step}>
          {step === 1 ? null : (
            <span
              css={[
                styles.joint,
                (step === weakest || step - 1 === weakest) && styles.weakJoint,
              ]}
            />
          )}
          <span
            css={[
              size === "large" ? typeRole.bodySmall : typeRole.caption,
              typeModifier.numeric,
              corner.radius_round,
              flex.center,
              styles.step,
              styles[size],
              step === weakest && styles.weak,
            ]}
          >
            {step}
          </span>
        </Fragment>
      ))}
    </span>
  );
}
