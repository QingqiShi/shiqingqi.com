"use client";

import { CaretDownIcon } from "@phosphor-icons/react/dist/ssr/CaretDown";
import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { pointer } from "@tuja/ui/breakpoints.stylex";
import { color } from "@tuja/ui/color.stylex";
import { CodeBlock, type CodeToken } from "@tuja/ui/components/code-block";
import { FlowBlock } from "@tuja/ui/components/flow-block";
import { Text } from "@tuja/ui/components/text";
import { useDisclosure } from "@tuja/ui/hooks/use-disclosure";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import { transition } from "@tuja/ui/primitives/motion.stylex";
import { quietSurface } from "@tuja/ui/primitives/quiet-surface.stylex";
import { buttonReset } from "@tuja/ui/primitives/reset.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { typeRole } from "@tuja/ui/primitives/type.stylex";
import { border, font, rhythm, space } from "@tuja/ui/tokens.stylex";
import type { StyleProp } from "@tuja/ui/types";
import type { ReactNode } from "react";
import { Identifier } from "./identifier.tsx";

interface SpecimenRevealProps {
  /** What the specimen shows, in prose. Already localised. */
  caption?: string;
  /** The token or primitive name the specimen shows, rendered as an `Identifier`. */
  token?: string;
  /** The source of the instance. Leave it out to leave the control out. */
  source?: readonly CodeToken[];
  /** StyleX overrides for the cell, merged last. */
  css?: StyleProp;
  /** The instance itself. */
  children: ReactNode;
}

/**
 * The specimen cell, and the panel that opens under it. The two are siblings,
 * so in a `SpecimenGrid` the panel spans every track instead of squeezing into
 * one 220px cell. This is the only part of a specimen that runs in the browser.
 */
export function SpecimenReveal({
  caption,
  token,
  source,
  css,
  children,
}: SpecimenRevealProps) {
  const { open, triggerProps, panelProps } = useDisclosure();

  return (
    <>
      <FlowBlock css={[stack.tight, styles.cell, css]}>
        <div data-spacing-scope="" css={styles.stage}>
          {children}
        </div>
        <FlowBlock css={styles.row}>
          <Text as="span" look="caption" tone="muted" css={styles.caption}>
            {caption}
            {caption && token ? " " : null}
            {token ? (
              <span css={styles.token}>
                <Identifier>{token}</Identifier>
              </span>
            ) : null}
          </Text>
          {source ? (
            <button
              {...triggerProps}
              css={[
                buttonReset.base,
                quietSurface.interactive,
                corner.radius_1,
                typeRole.caption,
                styles.control,
              ]}
            >
              {/* `aria-expanded` reports the state, so the name holds still. */}
              {t({ en: "Code", zh: "代码" })}
              <span
                aria-hidden
                css={[
                  styles.caret,
                  transition.transform,
                  open && styles.caretUp,
                ]}
              >
                <CaretDownIcon weight="bold" />
              </span>
            </button>
          ) : null}
        </FlowBlock>
      </FlowBlock>
      {/* No `display` here: the panel collapses through the `hidden` attribute,
          which any `display` declaration would override. */}
      {source ? (
        <FlowBlock {...panelProps} css={[corner.radius_2, styles.panel]}>
          <CodeBlock
            source={source}
            label={t({ en: "Code", zh: "代码" })}
            css={styles.code}
            contentCss={styles.codeInset}
          />
        </FlowBlock>
      ) : null}
    </>
  );
}

const styles = stylex.create({
  // Under a coarse pointer, the hit area of the Code control extends 12px
  // above it. The larger gap keeps that hit area off the specimen.
  cell: {
    minInlineSize: 0,
    gap: { default: rhythm.tight, [pointer.coarse]: rhythm.item },
  },
  // A block, not a flex row. A flex row shrinks every child to its own
  // content, which is right for a button and wrong for a card, a divider or a
  // page shell. Those fill the showcase column, and in a flex row each would
  // need `inlineSize: 100%` added where it is used, which puts doc scaffolding
  // into the source that a reader copies. In a block, a block-level specimen
  // fills the column and an inline-flex control keeps its own width.
  stage: {
    display: "block",
  },
  row: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: rhythm.item,
    minInlineSize: 0,
  },
  // Size and tone come from `Text`; this only lets a long caption shrink
  // rather than push the control out of the row.
  caption: {
    minInlineSize: 0,
  },
  token: {
    fontFamily: font.familyMono,
  },
  // Always visible, never hover-only: a touch or keyboard visitor gets no
  // hover to reveal it with.
  control: {
    display: "inline-flex",
    alignItems: "center",
    gap: rhythm.inline,
    flexShrink: 0,
    paddingInline: space._1,
    paddingBlock: space._00,
    fontWeight: font.weight_6,
    color: {
      default: color.mutedForeground,
      ":hover": { default: null, [pointer.canHover]: color.foreground },
    },
  },
  caret: {
    display: "inline-flex",
    color: color.mutedForeground,
  },
  caretUp: {
    transform: "rotate(180deg)",
  },
  // Spans every track of a `SpecimenGrid`, so the snippet reads at the full
  // width of the row rather than inside one 220px cell. The declaration is
  // inert outside a grid, where the panel simply stacks under the cell.
  panel: {
    gridColumn: "1 / -1",
    borderWidth: border.size_1,
    borderStyle: "solid",
    borderColor: color.border,
    backgroundColor: color.popover,
    minInlineSize: 0,
  },
  code: {
    borderRadius: `calc(${border.radius_2} - ${border.size_1})`,
    cornerShape: "squircle",
  },
  codeInset: {
    paddingBlock: `calc(${space._2} - ${border.size_1})`,
    paddingInline: `calc(${space._2} - ${border.size_1})`,
  },
});
