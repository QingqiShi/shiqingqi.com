import * as stylex from "@stylexjs/stylex";
import { color } from "@tuja/ui/color.stylex";
import { border, rhythm } from "@tuja/ui/tokens.stylex";

/**
 * Shared layout styles for the component specimens that each overview tile
 * shows under its copy. Each specimen module picks one of these and nothing
 * more: `row` for a small cluster, `stack` for a vertical sample, and
 * `fill.inline` from `@tuja/ui/primitives/layout.stylex` for the controls
 * (fields, a callout, a card) that span the tile.
 *
 * Everything centres on the plate. The plate is a frame around the specimen,
 * not a continuation of the copy above it, so the specimen sits in the middle
 * of it, like a thumbnail in its mount. The plates are all one size and the
 * specimens are not, so without centring a row of tiles would look like a
 * ragged left column with empty space trailing off to the right.
 *
 * Two styles do the centring, and each owns a different box.
 * `styles.specimen` in `overview-tile.tsx` centres the specimen box on the
 * plate, which settles every specimen narrower than its plate. Once a box is as
 * wide as the plate, because it asked to be or because its content overran,
 * that declaration has nothing left to move. The styles here then place the
 * contents inside the box.
 *
 * `fill.inline` sets the width only. It never sets `align-self: stretch`,
 * which would pull a callout or a field to the full height of its row and make
 * it read as a panel instead of one specimen. It does not always make a
 * specimen as wide as the plate, because the receiving component decides where
 * it lands. Callout, Card, Divider, Skeleton, Select and the Menu button stage
 * put `css` on their rendered root. Text field and Textarea take it as
 * `controlCss`, on their inner control, and leave the field root as wide as its
 * content. So `fill.inline` does not show that a specimen fills its plate:
 * check the rendered root. For those two components the wrapper's centring is
 * also needed.
 *
 * Anything beyond arrangement, such as a wireframe's chrome or a
 * component-specific width cap, stays local to the specimen that needs it.
 */
export const specimenLayout = stylex.create({
  row: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    // Matters only once a cluster wraps. While the cluster fits, the row
    // shrinks to it and the specimen wrapper centres that box. Once it does
    // not fit, the row is as wide as the space it was given (a flex item
    // shrinks to the available width, not to its longest line). Without this,
    // every line, the first included, would sit at the inline start of a
    // plate-wide box.
    justifyContent: "center",
    gap: rhythm.tight,
  },
  // Both axes, because a stack hits the same limit as the row. When one of
  // its rows is wider than the plate, the box stretches to the plate, and in
  // every other case the rows are narrower than the box. So the rows centre
  // within the box (`align-items`), and the lines of a wrapped row centre
  // within the row (`text-align`). Otherwise a sample whose copy overruns sits
  // flush at the inline start, next to neighbours that do not.
  //
  // So the prose samples show centred copy, which is not how Text or Heading
  // are used in a page. At thumbnail size, in a grid of centred specimens,
  // matching the grid matters more than matching real use. The component's own
  // page shows it in real prose.
  //
  // Opting out takes two steps: `align-items` reaches the direct children
  // only, and `text-align` inherits all the way down. A specimen that wants
  // its own alignment (so far only `checkbox-specimen.tsx`) must unset both,
  // or its rows line up above copy that is still centred.
  stack: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    textAlign: "center",
    gap: rhythm.tight,
  },
});

/**
 * Frame for the specimens whose subject is a whole page, so they cannot render
 * live inside a tile:
 * - Sheet renders in a fixed, focus-trapping layer.
 * - The four page shells own the viewport and the `<main>` landmark.
 * - Progressive blur paints nothing of its own, only its effect on the page
 *   behind it.
 * - Sticky controls stays at its offset only while a page scrolls under it, and
 *   a tile never scrolls.
 * Each is drawn as a miniature page instead, from the same tokens as the real
 * components, so the diagram follows the system's surfaces and borders even
 * though it is not the component itself.
 *
 * Menu button is also composed by hand, but its subject is a control, not a
 * page, so it stages its own popup and does not use this frame.
 */
export const wireframe = stylex.create({
  page: {
    position: "relative",
    display: "flex",
    // Column by default: two of the three shells stack their parts, and the
    // sidebar shell, the only one laid out across, says so where it is used.
    flexDirection: "column",
    inlineSize: "100%",
    // Fills the plate. These are diagrams of a whole page, and the overview
    // marks them as plate-filling, so the wrapper stretches and this
    // percentage has a definite height to resolve against.
    blockSize: "100%",
    // A minimum height in `rem`, which follows the `space` tokens the children
    // are built from, for when the row leaves the plate shorter than the
    // contents need. In `px` it stayed fixed while the children grew with the
    // root font size, and the header/footer miniature, which has almost no
    // slack, pushed its footer bar out through `overflow: hidden`. That lost
    // the one element that sets it apart from the sidebar shell.
    minBlockSize: "4.75rem",
    borderWidth: border.size_1,
    borderStyle: "solid",
    borderColor: color.border,
    borderRadius: border.radius_2,
    cornerShape: "squircle",
    // Lighter than the sunken plate it sits on, in both themes, so the
    // miniature reads as a page lying on the specimen plate and does not
    // dissolve into it.
    backgroundColor: color.card,
  },
  // For a miniature whose own parts run out to the page's edge (a rail, a
  // header bar, a footer bar), which would otherwise show square corners over
  // the page's rounded ones. The Progressive blur miniature leaves it off: its
  // content is inset, and a squircle-cornered clip above the layers of a blur
  // makes Chrome drop their masks and render one flat blur.
  clip: {
    overflow: "hidden",
  },
});
