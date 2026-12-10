import * as stylex from "@stylexjs/stylex";
import { Link } from "@tuja/next-links/link";
import { pointer } from "@tuja/ui/breakpoints.stylex";
import { color } from "@tuja/ui/color.stylex";
import { cardSurface } from "@tuja/ui/components/card.stylex";
import { Text } from "@tuja/ui/components/text";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import {
  duration,
  easing,
  motionTokens,
  transition,
} from "@tuja/ui/primitives/motion.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { typeRole } from "@tuja/ui/primitives/type.stylex";
import { border, rhythm, space } from "@tuja/ui/tokens.stylex";
import type { DesignSystemPath } from "#src/design-system/routes/types.ts";
import { getComponentSpecimen } from "#src/design-system/specimens/index.tsx";
import { IlloLayer } from "#src/design-system/tile-illustrations/illo-layer.tsx";
import { getTileIllustration } from "#src/design-system/tile-illustrations/index.tsx";
import { tileMarker } from "./overview-tile.stylex.ts";

interface OverviewTileProps {
  /** Which route this tile leads to; also selects its illustration or specimen. */
  path: DesignSystemPath;
  href: string;
  label: string;
  description: string;
}

/**
 * One card in the design-system overview grid: copy, a stretched link, and
 * either a live specimen for a component route or a generated picture for any
 * other route.
 *
 * It owns the whole tile, and the overview page does not inline the markup,
 * because the pieces depend on each other. The z-index ladder below spans the
 * illustration or specimen, copy, plate and link, and the `::after` focus ring
 * only works while the link stays unpositioned. This component can enforce
 * those rules. A `.map()` on a page that is otherwise localised copy cannot.
 */
export function OverviewTile({
  path,
  href,
  label,
  description,
}: OverviewTileProps) {
  const illustration = getTileIllustration(path);
  const specimen = getComponentSpecimen(path);

  return (
    // A plain element that wraps a stretched link, not a link that wraps
    // everything. The component specimens render real buttons, inputs and
    // selects, and interactive content inside an `<a>` is invalid (the HTML
    // parser even moves an anchor out of another anchor). `styles.link` instead
    // casts a pseudo-element over the whole surface, so the entire tile still
    // activates the link.
    <div
      // IlloLayer locates its tile by this attribute, not by tag.
      data-illo-tile={illustration ? "" : undefined}
      css={[
        cardSurface.base,
        cardSurface.interactive,
        styles.tile,
        transition.colors,
        illustration ? styles.tileIllustrated : null,
        tileMarker,
      ]}
    >
      {illustration ? <IlloLayer>{illustration}</IlloLayer> : null}
      <div css={stack.text}>
        <Link href={href} {...stylex.props(typeRole.h3, styles.link)}>
          {label}
        </Link>
        <Text
          as="span"
          look="bodySmall"
          tone="muted"
          css={[styles.description, specimen ? styles.descriptionFixed : null]}
        >
          {description}
        </Text>
      </div>
      {specimen ? (
        // `inert` keeps the specimens out of the tab order and the
        // accessibility tree: they are an illustration of the component, not a
        // working copy of it.
        //
        // Two elements, because the plate and the specimen behave differently.
        // The plate is structure and holds still, while only its contents lose
        // their colour at rest. Putting that treatment on the plate would fade
        // the plate too, so the tile's shape would change on hover.
        <div css={[corner.radius_2, styles.plate]} inert>
          <div
            css={[
              styles.specimen,
              specimen.fillsPlate ? styles.specimenFillsPlate : null,
            ]}
          >
            {specimen.element}
          </div>
        </div>
      ) : null}
    </div>
  );
}

const styles = stylex.create({
  tile: {
    // Positioning context for the stretched link's overlay and for the
    // illustration or specimen. `isolation` keeps their z-indexes local.
    //
    // No clip: some specimens are a Scroll mask or a Progressive blur, and a
    // squircle-cornered clip anywhere above their layers makes Chrome drop the
    // masks and render one flat blur. The three things that the clip held in
    // now cut themselves instead. The overlay's `::after` sets the card's
    // radius below, the illustration layer inherits it in `IlloLayer`, and the
    // specimen wrapper cuts an oversized specimen with its own clip, which has
    // no radius, so the masks are unaffected.
    position: "relative",
    isolation: "isolate",
    display: "flex",
    flexDirection: "column",
    gap: rhythm.item,
    padding: space._4,
  },
  // Taller than the plain tiles (~3:2) so the bottom-anchored illustration has room.
  tileIllustrated: {
    minBlockSize: "184px",
    justifyContent: "flex-start",
  },
  // The stretched link: `::after` covers the tile so a click anywhere on it
  // navigates. It also draws the focus ring that the surface can no longer
  // draw for itself, because the ring of `cardSurface.interactive` keys off
  // `:focus-visible` on the focused element, and that element is now this
  // link and not the tile.
  //
  // Stacking, all inside the tile's `isolation: isolate`: the illustration or
  // specimen sits at 0, the copy and the plate at 1, and the link above both at
  // 3. Otherwise its `::after` would paint under the plate, which is later in
  // the DOM, and the specimens would carve dead zones out of the tile. The link
  // must stay unpositioned so `::after` resolves against the tile; a flex item
  // honours `z-index` without being positioned. Every layer needs an explicit
  // `z-index`, because one positioned or z-indexed sibling would otherwise
  // paint over the rest.
  link: {
    zIndex: 3,
    color: color.foreground,
    textDecoration: "none",
    // A solid, transparent outline suppresses the browser's default focus
    // ring, the same way `cardSurface.interactive` and `a11y.focusRing` do.
    // Without it the browser draws its default ring tight around the title row
    // while `::after` draws the intended one around the whole card, so each
    // tile shows two mismatched indicators. The tile used to be the link and
    // inherited this suppression from `cardSurface.interactive`. Moving focus
    // to an inner anchor left the suppression behind.
    outlineWidth: border.size_2,
    outlineStyle: "solid",
    "::after": {
      content: '""',
      position: "absolute",
      inset: 0,
      borderRadius: border.radius_3,
      cornerShape: "squircle",
      outlineWidth: border.size_2,
      outlineStyle: "solid",
      outlineOffset: `calc(-1 * ${border.size_2})`,
      outlineColor: "transparent",
    },
    outlineColor: {
      default: "transparent",
      ":focus-visible": { "::after": color.primary },
    },
  },
  description: {
    zIndex: 1,
  },
  // Every component tile holds three lines of description, so that all the
  // tiles have one height. A longer description ends in an ellipsis.
  descriptionFixed: {
    display: "-webkit-box",
    overflow: "hidden",
    minBlockSize: "3lh",
    WebkitBoxOrient: "vertical",
    WebkitLineClamp: 3,
  },
  // A sunken plate inside the card's padding, with a fill and a radius but no
  // border. That sets it apart from a card inside a card: nineteen bordered
  // wells would add nineteen edges to the grid, and an unbordered plate reads
  // as a recess in the surface it sits on. The radius steps down from the
  // card's own (`radius_3` outer, `radius_2` inner), so the two curves nest
  // and do not compete.
  //
  // The plate is a golden rectangle, so its height follows from its width and
  // every plate on the page is the same size, however small or tall its
  // specimen is. A specimen taller than the plate does not make it taller:
  // the specimen shows past the plate, so keep each specimen within it.
  plate: {
    zIndex: 1,
    pointerEvents: "none",
    display: "flex",
    alignItems: "center",
    aspectRatio: "1.618",
    minBlockSize: 0,
    padding: space._3,
    backgroundColor: color.muted,
  },
  // At rest the specimen has no colour and is held back. It returns to full
  // strength when the tile is engaged, the same way the tile illustrations go
  // from grey to gold, so both halves of the overview behave alike. This lets
  // the copy lead: nineteen live components, each with its own hue at full
  // strength all at once, would be a field of competing colour that no
  // restraint within a single tile can fix.
  //
  // Greyscale keeps the specimen from reading as "disabled". A disabled control
  // is faded but still coloured. A fully desaturated one reads as a specimen at
  // rest, and the true colour is one hover or press away.
  //
  // Held below life size, like a gallery thumbnail. That costs the one thing
  // live specimens were for: you can no longer read a control's true size off
  // the tile. That reading was already unreliable beside nineteen different
  // components, and the detail page is where sizing is documented. In return, a
  // specimen can never be mistaken for a working control, which matters more
  // here than a pixel-accurate button.
  //
  // Centred on the plate, and scaled from that centre so the thumbnail shrinks
  // in place. The plate is a frame around the specimen, not a continuation of
  // the copy above it. Every plate in a row is the same size while the
  // specimens inside differ, so pinning them to the inline edge left each one
  // with a different amount of empty plate trailing off.
  //
  // This centres the specimen box, which is the whole mechanism for every
  // specimen narrower than its plate. The element is `inline-size: 100%`, so
  // the same `justify-content` on `styles.plate` would do nothing, and this
  // style cannot move up there. Its counterpart is in
  // `specimens/specimen.stylex.ts`: once a box is as wide as the plate, there
  // is nothing left to move here, and those styles place the contents inside
  // the box.
  //
  // On touch the specimen stays at rest and shows live only while a finger
  // presses the tile. The plate is `inert`, so focus comes from the link in the
  // tile.
  specimen: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    inlineSize: "100%",
    // Cuts a specimen wider than its plate, which the tile can no longer clip.
    // It has no radius, so it is not the kind of clip that strips a mask, and
    // it uses `clip` and not `hidden`, so the wrapper never becomes a scroll
    // container. The margin leaves room for what an Avatar's badge and a focus
    // ring paint outside their own box, which a cut at the box edge would
    // slice off.
    overflow: "clip",
    overflowClipMargin: space._1,
    transform: "scale(0.85)",
    transformOrigin: "center",
    filter: {
      default: "grayscale(1)",
      [stylex.when.ancestor(":is(:focus-within, :active)", tileMarker)]:
        "grayscale(0)",
      [pointer.canHover]: {
        default: null,
        [stylex.when.ancestor(":hover", tileMarker)]: "grayscale(0)",
      },
    },
    // 0.9, not the stronger fade it started at. The specimens render real
    // text, and `mutedForeground` at 0.62 over the sunken plate has a contrast
    // of 2.71:1 in the light theme, well under the 4.5:1 minimum. At 0.9 it
    // passes (4.89:1), and greyscale does most of the work of pushing the
    // specimen back anyway. Any lower value must be checked against light-theme
    // muted text on `color.muted`, which is the worst case.
    opacity: {
      default: 0.9,
      [stylex.when.ancestor(":is(:focus-within, :active)", tileMarker)]: 1,
      [pointer.canHover]: {
        default: null,
        [stylex.when.ancestor(":hover", tileMarker)]: 1,
      },
    },
    // A crossfade, which is already safe under reduced motion, so it needs no
    // separate reduced-motion branch.
    transition: `opacity ${duration._300} ${easing.easeOut}, filter ${duration._300} ${easing.easeOut}`,
    // Spinner and Skeleton are the only two components that exist to move, and
    // in a grid where two of nineteen tiles never stop moving, those two tiles
    // ask to be looked at. `motionTokens.playState` inherits, so this one
    // declaration reaches both the inner ring of the Spinner and every Skeleton
    // bar, and neither specimen needs to know it is inside a tile.
    //
    // Under reduced motion it changes nothing for Skeleton, which sets
    // `animation-name: none` and so has no animation left to pause. Spinner
    // keeps turning at the slower easing. The Skeleton tile is still in both
    // states, which is right for someone who asked not to see movement.
    [motionTokens.playState]: {
      default: "paused",
      [stylex.when.ancestor(":is(:focus-within, :active)", tileMarker)]:
        "running",
      [pointer.canHover]: {
        default: null,
        [stylex.when.ancestor(":hover", tileMarker)]: "running",
      },
    },
  },
  // The page miniatures fill the plate instead of sitting on it. They are
  // stretched, so the wireframe's `block-size: 100%` has a definite height to
  // resolve against, and not scaled. With the thumbnail scale they were 85% of
  // the plate, with a margin of plate showing on every side, so a diagram of a
  // whole page read as a small card adrift inside a much larger one.
  specimenFillsPlate: {
    alignSelf: "stretch",
    transform: "none",
  },
});
