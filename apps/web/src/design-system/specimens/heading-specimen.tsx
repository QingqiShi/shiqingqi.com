import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { Heading } from "@tuja/ui/components/heading";
import { Text } from "@tuja/ui/components/text";
import { specimenLayout } from "./specimen.stylex.ts";

/**
 * A heading leading a piece of copy.
 *
 * It does not show the scale: `h4` is the only look that fits under the tile's
 * own title (1.1rem at weight 700) without outranking it, and no two looks
 * below that size differ by a useful ratio. The relationship to the body copy
 * is also the better thing to show: it is what a heading is for, and why
 * `level` and `look` are separate props.
 */
export function HeadingSpecimen() {
  return (
    <div css={[specimenLayout.stack, styles.lines]}>
      <Heading level={3} look="h4">
        {t({ en: "Section title", zh: "章节标题" })}
      </Heading>
      <Text look="bodySmall" tone="muted">
        {t({
          en: "And the copy it introduces.",
          zh: "以及它所引导的正文。",
        })}
      </Text>
    </div>
  );
}

const styles = stylex.create({
  lines: {
    gap: 0,
  },
});
