"use client";

import { EyeIcon } from "@phosphor-icons/react/dist/ssr/Eye";
import { SignOutIcon } from "@phosphor-icons/react/dist/ssr/SignOut";
import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { Button } from "@tuja/ui/components/button";
import { Popover } from "@tuja/ui/components/popover";
import { Text } from "@tuja/ui/components/text";
import { pageGutter } from "@tuja/ui/primitives/page-column.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { tabViewWidth } from "@tuja/ui/primitives/view-width.stylex";
import { controlHeight, layer } from "@tuja/ui/tokens.stylex";
import { useFinanceRuntime } from "../replica/use-finance-runtime.ts";
import { floatingActionTokens } from "./floating-action.stylex.ts";
import { useSignOut } from "./use-sign-out.ts";

/**
 * On every demo screen, says that changes are not saved. It sits at the
 * bottom start, level with the Add action, and opens an explanation of the
 * demo with a way to leave it. Renders nothing outside the demo. Render it
 * inside the `TabView`: from the rail width up, it stays at the start of the
 * content, beside the rail or the sidebar.
 */
export function DemoNotice() {
  const { readOnly } = useFinanceRuntime();
  const { busy, signOut } = useSignOut();
  const label = t({ en: "Demo · not saved", zh: "演示 · 不保存" });

  if (!readOnly) return null;

  return (
    <div css={styles.anchor}>
      <Popover
        placement="top-start"
        aria-label={t({ en: "Demo", zh: "演示" })}
        css={styles.popover}
        trigger={(props) => (
          <Button size="sm" {...props} icon={<EyeIcon weight="bold" />}>
            {label}
          </Button>
        )}
      >
        <div css={stack.item}>
          <Text look="bodySmall">
            {t({
              en: "This household is made up. Your changes stay in this tab until you reload or leave, and nothing is sent.",
              zh: "这个家庭是虚构的。你的更改只保留在此标签页中，刷新或离开后即消失，不会发送到服务器。",
            })}
          </Text>
          <Button
            size="sm"
            look="outline"
            icon={<SignOutIcon weight="bold" />}
            loading={busy}
            onClick={signOut}
          >
            {t({ en: "Leave the demo", zh: "离开演示" })}
          </Button>
        </div>
      </Popover>
    </div>
  );
}

const styles = stylex.create({
  anchor: {
    position: { default: "fixed", [tabViewWidth.fromRail]: "sticky" },
    zIndex: layer.header,
    // The anchor has zero height, so the notice sits at the end of the content
    // without taking space, and its button rests on the bottom edge.
    display: "flex",
    alignItems: "flex-end",
    blockSize: 0,
    insetInlineStart: pageGutter.inlineStart,
    // A sticky box does not move inline by `insetInlineStart`, so padding does it.
    paddingInlineStart: {
      default: 0,
      [tabViewWidth.fromRail]: pageGutter.inlineStart,
    },
    insetBlockEnd: `calc(${floatingActionTokens.insetBlockEnd} + (${floatingActionTokens.blockSize} - ${controlHeight.sm}) / 2)`,
  },
  popover: {
    inlineSize: "18rem",
  },
});
