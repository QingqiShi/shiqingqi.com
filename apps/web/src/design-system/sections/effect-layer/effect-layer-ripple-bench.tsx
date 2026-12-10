"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { breakpoints } from "@tuja/ui/breakpoints.stylex";
import { color } from "@tuja/ui/color.stylex";
import { Badge } from "@tuja/ui/components/badge";
import { Button } from "@tuja/ui/components/button";
import { Switch } from "@tuja/ui/components/switch";
import { Text } from "@tuja/ui/components/text";
import { useEffectElement } from "@tuja/ui/hooks/use-effect-element";
import { useRipple } from "@tuja/ui/hooks/use-ripple";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import { flex } from "@tuja/ui/primitives/flex.stylex";
import { cluster, row, stack } from "@tuja/ui/primitives/stack.stylex";
import { typeRole } from "@tuja/ui/primitives/type.stylex";
import { border, font, rhythm, space } from "@tuja/ui/tokens.stylex";
import type { StyleProp } from "@tuja/ui/types";
import { useState, type ReactNode, type Ref } from "react";

interface TileProps {
  name: string;
  token: string;
  css: StyleProp;
  children?: ReactNode;
}

function Tile({
  name,
  token,
  css,
  children,
  ref,
}: TileProps & { ref: Ref<HTMLDivElement> }) {
  return (
    <div
      ref={ref}
      data-effect-registered=""
      data-ripple-test={name}
      css={[flex.col, styles.tile, css]}
    >
      {children}
      <span css={[typeRole.caption, styles.token]}>{token}</span>
    </div>
  );
}

function TileWithRipple({
  ambient,
  ...props
}: TileProps & { ambient?: boolean }) {
  const ref = useRipple({ ambient });
  return <Tile ref={ref} {...props} />;
}

function TileWithEffectElement(props: TileProps) {
  const ref = useEffectElement();
  return <Tile ref={ref} {...props} />;
}

/**
 * Elements made for checking Ripple: fills from opaque to translucent,
 * different corners, a control, a pill, a registered element without a
 * ripple for rings to fade against, and a switch that puts one tile on the
 * ambient beat.
 */
export function EffectLayerRippleBench() {
  const [ambient, setAmbient] = useState(false);
  const [presses, setPresses] = useState(0);
  const buttonRipple = useRipple();
  const badgeRipple = useRipple();

  return (
    <div css={stack.item}>
      <label css={[row.tight, styles.control]}>
        {/* The control draws no effect, so that the effect layer holds only the elements that the bench tests. */}
        <Switch
          effect="none"
          value={ambient ? "on" : "off"}
          onChange={(state) => {
            setAmbient(state === "on");
          }}
        />
        <Text look="bodySmall">
          {t({
            en: "Pulse the accent tile on a beat",
            zh: "让强调色方块按节拍脉动",
          })}
        </Text>
      </label>

      <div css={styles.grid}>
        <TileWithRipple
          name="raised"
          token="color.popover"
          css={[corner.radius_3, styles.raised]}
        />
        <TileWithRipple
          ambient={ambient}
          name="accent"
          token="color.primary"
          css={[corner.radius_4, styles.accent]}
        />
        <TileWithRipple
          name="accent-subtle"
          token="color.primarySubtle"
          css={[corner.radius_3, styles.accentSubtle]}
        />
        <TileWithRipple
          name="glass"
          token="color.glass"
          css={[corner.radius_2, styles.glass]}
        />
        <TileWithEffectElement
          name="no-ripple"
          token="useEffectElement"
          css={[corner.radius_3, styles.plain]}
        >
          <Text look="caption" tone="muted">
            {t({ en: "Registered, no ripple", zh: "已登记，无涟漪" })}
          </Text>
        </TileWithEffectElement>
        <TileWithRipple
          name="info"
          token="color.info"
          css={[corner.radius_5, styles.info]}
        />
      </div>

      <div css={cluster.item}>
        <Button
          ref={buttonRipple}
          data-effect-registered=""
          onClick={() => {
            setPresses((count) => count + 1);
          }}
        >
          {t({ en: "Count presses", zh: "计数按下次数" })}
        </Button>
        <Badge ref={badgeRipple} data-effect-registered="" intent="success">
          {String(presses)}
        </Badge>
      </div>
    </div>
  );
}

const styles = stylex.create({
  control: {
    alignSelf: "flex-start",
  },
  grid: {
    display: "grid",
    gridTemplateColumns: {
      default: "repeat(2, minmax(0, 1fr))",
      [breakpoints.md]: "repeat(3, minmax(0, 1fr))",
    },
    gap: rhythm.item,
  },
  tile: {
    justifyContent: "flex-end",
    blockSize: space._11,
    padding: space._3,
  },
  token: {
    fontFamily: font.familyMono,
    overflowWrap: "anywhere",
  },
  raised: {
    color: color.foreground,
    backgroundColor: color.popover,
    borderWidth: border.size_1,
    borderStyle: "solid",
    borderColor: color.border,
  },
  accent: {
    color: color.primaryForeground,
    backgroundColor: color.primary,
  },
  accentSubtle: {
    color: color.primaryText,
    backgroundColor: color.primarySubtle,
  },
  glass: {
    color: color.foreground,
    backgroundColor: color.glass,
  },
  plain: {
    color: color.foreground,
    backgroundColor: color.card,
    borderWidth: border.size_1,
    borderStyle: "dashed",
    borderColor: color.border,
  },
  info: {
    color: color.infoForeground,
    backgroundColor: color.info,
  },
});
