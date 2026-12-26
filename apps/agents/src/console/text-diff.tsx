import * as stylex from "@stylexjs/stylex";
import { color } from "@tuja/ui/color.stylex";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import { typeRole } from "@tuja/ui/primitives/type.stylex";
import { border, space } from "@tuja/ui/tokens.stylex";
import { diffWordsWithSpace } from "diff";
import { Fragment } from "react";

/** How much unchanged text shows on each side of a change. */
const CONTEXT_CHARS = 60;

/** The unchanged text between two changes, without its middle when it is long. */
function shorten(text: string, isFirst: boolean, isLast: boolean): string {
  const head = isFirst ? "" : text.slice(0, CONTEXT_CHARS);
  const tail = isLast ? "" : text.slice(-CONTEXT_CHARS);
  return text.length <= head.length + tail.length + 1
    ? text
    : `${head}…${tail}`;
}

/** What changed between two texts, with the words around each change. */
export function TextDiff({ before, after }: { before: string; after: string }) {
  const segmenter = new Intl.Segmenter("zh", { granularity: "word" });
  const changes = diffWordsWithSpace(before, after, {
    intlSegmenter: segmenter,
  });
  return (
    <div css={[typeRole.bodySmall, corner.radius_3, styles.box]}>
      {changes.map(({ value, added, removed }, index) =>
        added ? (
          <ins key={index} css={styles.added}>
            {value}
          </ins>
        ) : removed ? (
          <del key={index} css={styles.removed}>
            {value}
          </del>
        ) : (
          <Fragment key={index}>
            {shorten(value, index === 0, index === changes.length - 1)}
          </Fragment>
        ),
      )}
    </div>
  );
}

const styles = stylex.create({
  box: {
    overflowWrap: "anywhere",
    whiteSpace: "pre-wrap",
    borderColor: color.border,
    borderStyle: "solid",
    borderWidth: border.size_1,
    padding: space._2,
  },
  added: {
    backgroundColor: color.successSubtle,
    color: color.successText,
    textDecoration: "none",
  },
  removed: {
    backgroundColor: color.destructiveSubtle,
    color: color.destructiveText,
  },
});
