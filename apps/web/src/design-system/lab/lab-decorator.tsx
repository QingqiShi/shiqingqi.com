"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { color } from "@tuja/ui/color.stylex";
import { EffectAttachment } from "@tuja/ui/components/effect-attachment";
import { headerControlsTokens } from "@tuja/ui/components/header-controls.stylex";
import { Text } from "@tuja/ui/components/text";
import { useScrollRegion } from "@tuja/ui/hooks/use-scroll-region";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import { fill, scrollbar } from "@tuja/ui/primitives/layout.stylex";
import { transition } from "@tuja/ui/primitives/motion.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { border, ratio, rhythm, space } from "@tuja/ui/tokens.stylex";
import type { ReactNode } from "react";
import { blurClip } from "#src/design-system/blur-clip.stylex.ts";
import {
  DeviceFrame,
  type DeviceFrameSize,
} from "#src/design-system/sections/components/device-frame.tsx";
import type { LabDecoratorKind } from "./types.ts";

interface LabDecoratorProps {
  kind: LabDecoratorKind;
  children: ReactNode;
}

const FRAME_BLOCK_SIZE = "26rem";

/**
 * The box a Specimen needs around it to show what it does: a scroller, a page
 * to float over, or a screen for a shell. The snippet leaves it out, because a
 * reader's page gives the same.
 */
export function LabDecorator({ kind, children }: LabDecoratorProps) {
  switch (kind) {
    case "scroll":
      return <ScrollDecorator>{children}</ScrollDecorator>;
    case "backdrop":
      return <BackdropDecorator>{children}</BackdropDecorator>;
    case "frame":
      return <FrameDecorator>{children}</FrameDecorator>;
    case "page":
      return (
        <FrameDecorator>
          <div css={styles.pageViewport}>{children}</div>
        </FrameDecorator>
      );
  }
}

/**
 * A short page in a box that scrolls: a title, the Specimen, then rows to
 * scroll under it, so a sticky box has a page to hold over.
 */
function ScrollDecorator({ children }: { children: ReactNode }) {
  const region = useScrollRegion();
  const { scroller, content } = region;
  const rows = [
    {
      title: t({ en: "Blade Runner 2049", zh: "银翼杀手 2049" }),
      year: "2017",
    },
    { title: t({ en: "Arrival", zh: "降临" }), year: "2016" },
    { title: t({ en: "Dune", zh: "沙丘" }), year: "2021" },
    { title: t({ en: "Sicario", zh: "边境杀手" }), year: "2015" },
    { title: t({ en: "Prisoners", zh: "囚徒" }), year: "2013" },
    { title: t({ en: "Enemy", zh: "宿敌" }), year: "2013" },
    { title: t({ en: "Incendies", zh: "焦土之城" }), year: "2010" },
  ];
  return (
    <div
      ref={scroller}
      css={[
        corner.radius_3,
        scrollbar.autoHide,
        transition.scrollbarColor,
        styles.scroller,
      ]}
    >
      <div ref={content} css={[stack.item, styles.scrollContent]}>
        <EffectAttachment value={region}>
          <Text look="bodySmall" weight="semibold">
            {t({ en: "Watchlist", zh: "待看清单" })}
          </Text>
          {children}
          {rows.map((row) => (
            <div key={row.title} css={[corner.radius_2, styles.row]}>
              <div css={[corner.radius_1, styles.poster]} />
              <div css={stack.text}>
                <Text look="bodySmall" weight="semibold">
                  {row.title}
                </Text>
                <Text look="caption" tone="muted">
                  {row.year}
                </Text>
              </div>
            </div>
          ))}
        </EffectAttachment>
      </div>
    </div>
  );
}

/**
 * A page of text for the Specimen to float over and blur. The transform holds
 * a blur in a fixed box, and the clip keeps it in the decorator.
 */
function BackdropDecorator({ children }: { children: ReactNode }) {
  const lines = [
    t({
      en: "This draft has three edits that are not in the shared copy yet.",
      zh: "这份草稿有三处修改尚未同步到共享副本。",
    }),
    t({
      en: "Anyone who opens the shared copy still sees the version from Tuesday.",
      zh: "打开共享副本的人看到的仍是周二的版本。",
    }),
    t({
      en: "Autosave runs every five minutes while the editor stays open.",
      zh: "编辑器打开期间，每五分钟自动保存一次。",
    }),
    t({
      en: "Comments stay with the paragraph they were left on, also after an edit.",
      zh: "评论会跟随所在的段落，段落修改后也不会丢失。",
    }),
    t({
      en: "The history keeps each version for thirty days.",
      zh: "历史记录会将每个版本保留三十天。",
    }),
  ];
  return (
    <div css={[blurClip.base, styles.backdropClip]}>
      <div css={[corner.radius_3, styles.backdrop]}>
        <div css={[stack.item, styles.backdropText]}>
          {lines.map((line) => (
            <Text key={line} look="bodySmall" tone="muted">
              {line}
            </Text>
          ))}
        </div>
        <EffectAttachment value="containing-block">{children}</EffectAttachment>
      </div>
    </div>
  );
}

function FrameDecorator({ children }: { children: ReactNode }) {
  const sizes: DeviceFrameSize<"wide" | "phone">[] = [
    {
      value: "wide",
      label: t({ en: "Wide", zh: "宽" }),
      inlineSize: "100%",
      blockSize: FRAME_BLOCK_SIZE,
    },
    {
      value: "phone",
      label: t({ en: "Phone", zh: "手机" }),
      inlineSize: "24.375rem",
      blockSize: FRAME_BLOCK_SIZE,
    },
  ];
  return (
    <div css={fill.inline}>
      <DeviceFrame
        label={t({ en: "Width of the frame", zh: "框的宽度" })}
        sizes={sizes}
      >
        {children}
      </DeviceFrame>
    </div>
  );
}

const styles = stylex.create({
  // The decorator stands in for a page under a header strip, so a sticky row
  // sticks a step below its top edge.
  scroller: {
    [headerControlsTokens.clearance]: space._3,
    inlineSize: "28rem",
    maxInlineSize: "100%",
    blockSize: space._14,
    overflowY: "auto",
    overscrollBehavior: "contain",
    // The blur of a stuck row is in a fixed box, which the overflow does not
    // clip. A clip path clips it. A round arc at 0.6 of the radius cuts the
    // same corner as the squircle of the scroller.
    clipPath: "inset(0 round calc(1rem * .6))",
    borderWidth: border.size_1,
    borderStyle: "solid",
    borderColor: color.border,
    backgroundColor: color.background,
  },
  scrollContent: {
    position: "relative",
    padding: space._3,
  },
  row: {
    display: "flex",
    alignItems: "center",
    gap: rhythm.tight,
    padding: space._2,
    borderWidth: border.size_1,
    borderStyle: "solid",
    borderColor: color.border,
    backgroundColor: color.card,
  },
  poster: {
    flexShrink: 0,
    inlineSize: space._8,
    aspectRatio: ratio.poster,
    backgroundColor: color.muted,
  },
  backdropClip: {
    inlineSize: "34rem",
    maxInlineSize: "100%",
  },
  // No clip here: the blur fills this box and takes its corners.
  backdrop: {
    position: "relative",
    display: "flex",
    minBlockSize: "22rem",
    padding: space._4,
    borderWidth: border.size_1,
    borderStyle: "solid",
    borderColor: color.border,
    backgroundColor: color.card,
  },
  backdropText: {
    flexGrow: 1,
    justifyContent: "space-between",
  },
  // The frame does not scroll, so a shell that the page scrolls takes this
  // box as its page.
  pageViewport: {
    blockSize: "100%",
    overflowY: "auto",
    overscrollBehavior: "contain",
  },
});
