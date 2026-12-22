import * as stylex from "@stylexjs/stylex";
import { pageGutter } from "@tuja/ui/primitives/page-column.stylex";

const PHONE = "@container (width < 44rem)";

/** On a phone, a line that leads a page runs to the edges of the screen, and what must not touch an edge keeps the gutter. */
export const lineBleed = stylex.create({
  start: {
    marginInlineStart: {
      default: null,
      [PHONE]: `calc(-1 * ${pageGutter.inlineStart})`,
    },
  },
  end: {
    marginInlineEnd: {
      default: null,
      [PHONE]: `calc(-1 * ${pageGutter.inlineEnd})`,
    },
  },
  keepStart: {
    paddingInlineStart: { default: null, [PHONE]: pageGutter.inlineStart },
  },
  keepEnd: {
    paddingInlineEnd: { default: null, [PHONE]: pageGutter.inlineEnd },
  },
});
