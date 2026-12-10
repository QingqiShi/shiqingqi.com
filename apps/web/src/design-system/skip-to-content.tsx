import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { color } from "@tuja/ui/color.stylex";
import { Button } from "@tuja/ui/components/button";
import { pageGutter } from "@tuja/ui/primitives/page-column.stylex";
import { layer, safeArea, shadow, space } from "@tuja/ui/tokens.stylex";
import { DESIGN_SYSTEM_CONTENT_ID } from "#src/design-system/design-system-content-id.ts";

/**
 * Bypass block (WCAG 2.4.1) for the design-system shell. The sidebar lists
 * every route in the showcase, so without this link a keyboard visitor tabs
 * past about 30 links before reaching the page they asked for.
 *
 * Built as a `Button`, so the revealed link inherits the outline look and its
 * focus ring without restating either. This component adds only where the link
 * sits while hidden, and a fill, which an outline does not have, because the
 * link floats over the page.
 *
 * Local to `apps/web`: the site's other shell puts three controls before its
 * content, not thirty, so there is no second consumer to design for yet.
 */
export function SkipToContent() {
  return (
    <Button
      size="sm"
      look="outline"
      href={`#${DESIGN_SYSTEM_CONTENT_ID}`}
      css={styles.link}
    >
      {t({ en: "Skip to content", zh: "跳到主要内容" })}
    </Button>
  );
}

const styles = stylex.create({
  link: {
    position: "fixed",
    // Sits above the top of the viewport until focused, plus `space._8` of
    // clearance so the shadow cast below the pill stays off-screen too. Pinning
    // the block-end edge to the viewport's block-start hides the link whatever
    // its height: `inset` percentages resolve against the containing block, so
    // no percentage of the pill's own height is involved, and the pill clears
    // the edge however many lines the label wraps to.
    insetBlockEnd: { default: `calc(100% + ${space._8})`, ":focus": "auto" },
    insetBlockStart: {
      default: "auto",
      ":focus": `calc(${space._2} + ${safeArea.blockStart})`,
    },
    insetInlineStart: pageGutter.inlineStart,
    // A fixed box prints on each page, and its place above the first page is
    // the end of the previous page on each later one.
    visibility: { default: "visible", "@media print": "hidden" },
    // Above the menu button (`layer.header`) and a sheet (`layer.overlay`),
    // because a revealed skip link must never be under the header or a sheet.
    zIndex: layer.toaster,
    // Lifts the link off what it covers. The outline alone reads as part of
    // the page and not as an overlay.
    backgroundColor: color.card,
    boxShadow: shadow._4,
  },
});
