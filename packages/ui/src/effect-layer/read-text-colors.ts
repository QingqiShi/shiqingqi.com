import type { EffectColor } from "./parse-css-color.ts";
import { readFill } from "./read-element-box.ts";
import { shownOver } from "./ripple-color.ts";

/** @internal */
export interface TextColors {
  /** The colour of the surface under the text. */
  readonly paper: readonly [number, number, number];
  /** The colour of the text. */
  readonly ink: readonly [number, number, number];
}

/** The element whose own text comes first in `root`. */
function firstTextIn(root: Element) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    if (node.textContent?.trim() !== "" && node.parentElement !== null) {
      return node.parentElement;
    }
  }
  return root;
}

/**
 * The colour of the text in `root`, and of the surface that it is on: the
 * fills of `root` and of the elements around it, over `backdrop`. Both are
 * sRGB-encoded.
 *
 * @internal
 */
export function readTextColors(
  root: Element,
  backdrop: EffectColor,
): TextColors {
  const fills: EffectColor[] = [];
  for (
    let element: Element | null = root;
    element !== null;
    element = element.parentElement
  ) {
    const fill = readFill(getComputedStyle(element).backgroundColor);
    if (fill[3] > 0) fills.push(fill);
    if (fill[3] === 1) break;
  }
  const paper = fills.reduceRight<EffectColor>(
    (under, fill) => [...shownOver(fill, under), 1],
    backdrop,
  );
  const [red, green, blue] = paper;
  return {
    paper: [red, green, blue],
    ink: shownOver(readFill(getComputedStyle(firstTextIn(root)).color), paper),
  };
}
