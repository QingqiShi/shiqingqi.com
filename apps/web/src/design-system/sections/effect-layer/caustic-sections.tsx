import { t } from "@tuja/i18n";
import { Text } from "@tuja/ui/components/text";
import { SpecimenSection } from "#src/design-system/specimen-section.tsx";
import { UsageSnippet } from "#src/design-system/usage-snippet.tsx";
import { CausticSpecimen } from "./caustic-specimen.tsx";

/** The Caustic effect: what it draws and when. */
export function CausticSections() {
  return (
    <>
      <SpecimenSection label={t({ en: "Caustic", zh: "焦散" })} leadsWithText>
        <Text look="bodySmall" tone="muted">
          {t({
            en: "A caustic is the bright, folded light that a glass of water throws on a table. This one falls into an element once, when the element arrives, then slows down and comes to rest. Use it for a rare moment that a person has earned, such as closing the last task of the day.",
            zh: "焦散是一杯水投在桌面上的那种明亮、折叠的光。它在元素出现时照进来一次，随后放慢并静止。把它留给用户自己挣来的少有时刻，例如完成当天的最后一件事。",
          })}
        </Text>
        <CausticSpecimen />
        <Text look="bodySmall" tone="muted">
          {t({
            en: "Give the light an empty area at least 240px tall, and put the words at the bottom, where it runs out. Under reduced motion the light is still from the start. Where the effect layer is off, nothing draws, so give the element a still look of its own.",
            zh: "给光留出至少 240px 高的空白，把文字放在底部，光到那里已经散尽。在减少动态效果的设置下，光从一开始就是静止的。效果层关闭时什么也不会绘制，因此要给元素准备一个静态的样子。",
          })}
        </Text>
      </SpecimenSection>

      <UsageSnippet
        code={`"use client";

import * as stylex from "@stylexjs/stylex";
import { Card } from "@tuja/ui/components/card";
import { useCaustic } from "@tuja/ui/hooks/use-caustic";

function AllDone({ children }) {
  const ref = useCaustic();
  // ${t({ en: "Mount it when the light should run; it runs once.", zh: "在光该照进来时再挂载它；光只照一次。" })}
  return (
    <Card ref={ref} data-effect-content css={styles.card}>
      {children}
    </Card>
  );
}

const styles = stylex.create({
  card: { minBlockSize: "20rem", justifyContent: "flex-end" },
});`}
      />
    </>
  );
}
