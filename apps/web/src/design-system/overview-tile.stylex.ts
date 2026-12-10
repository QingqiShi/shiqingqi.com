import * as stylex from "@stylexjs/stylex";

/**
 * Marks an overview tile, so that its illustration or specimen can react to
 * the tile's own hover, focus and press state through
 * `stylex.when.ancestor(...)`. Neither the tile illustrations nor the
 * component specimens then need a shared signal variable or an `@property`
 * registration.
 *
 * It lives here and not beside the illustrations because both kinds read it:
 * the tile illustrations bloom from grey to gold, and the plate of a component
 * specimen lifts to full opacity.
 *
 * Consumers match `:focus-within`, not `:focus-visible`, beside a `:hover`
 * under `pointer.canHover`. The tile is a plain element that never takes focus
 * itself, so the state has to be read from the link inside it.
 * `:has(:focus-visible)` would be the exact equivalent, but `:has()` shipped in
 * Firefox 121, and this project's minimum is Firefox 120 (see
 * `packages/ui/README.md`).
 *
 * The two are equivalent for keyboard focus but not for the pointer.
 * `:focus-within` also matches plain `:focus`, which browsers put on an anchor
 * on mousedown. If a visitor presses on a tile and releases outside it, the
 * tile stays engaged until the next click lands elsewhere. That is accepted:
 * it takes a cancelled click to reach, and it clears itself. It does mean this
 * state must not be described as keyboard-only. Raising the minimum to Firefox
 * 121 would let `:has(:focus-visible)` close the gap.
 *
 * Consumers also match `:active`, so a touch screen shows the engaged state
 * while a finger presses the tile.
 */
export const tileMarker = stylex.defineMarker();
