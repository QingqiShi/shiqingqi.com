import * as stylex from "@stylexjs/stylex";
import { color } from "@tuja/ui/color.stylex";
import { border, rhythm, space } from "@tuja/ui/tokens.stylex";
import { wireframe } from "./specimen.stylex.ts";
import { WireframeBar } from "./wireframe-bar.tsx";

/**
 * A miniature page rather than the component, for the same reason as the
 * sidebar shell: the real one owns the viewport and the `<main>` landmark. The
 * diagram keeps what sets this shell apart from the sidebar shell: floating
 * header controls and an optional footer around a reading column.
 */
export function HeaderFooterLayoutSpecimen() {
  return (
    <div css={[wireframe.page, wireframe.clip]}>
      <div css={[styles.strip, styles.header]}>
        <div css={styles.group}>
          <WireframeBar width="1.25rem" />
        </div>
        <div css={styles.group}>
          <WireframeBar width="1.25rem" />
          <WireframeBar width="1.25rem" />
        </div>
      </div>
      <div css={styles.content}>
        <WireframeBar width="55%" strong />
        <WireframeBar width="80%" />
      </div>
      <div css={[styles.strip, styles.footer]}>
        <WireframeBar width="35%" />
      </div>
    </div>
  );
}

const styles = stylex.create({
  strip: {
    display: "flex",
    alignItems: "center",
    flexShrink: 0,
    gap: rhythm.tight,
    paddingBlock: space._1,
    paddingInline: space._2,
  },
  // Two small control groups floating at the ends of the measure: no fill and
  // no border, because the header is no longer a bar.
  header: {
    justifyContent: "space-between",
  },
  footer: {
    justifyContent: "center",
    marginBlockStart: "auto",
    backgroundColor: color.popover,
    borderBlockStartWidth: border.size_1,
    borderBlockStartStyle: "solid",
    borderBlockStartColor: color.border,
  },
  group: {
    display: "flex",
    gap: space._0,
  },
  content: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: rhythm.tight,
    paddingBlock: space._1,
    paddingInline: space._2,
  },
});
