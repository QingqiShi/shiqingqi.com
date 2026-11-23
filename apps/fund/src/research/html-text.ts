import { decodeEntities } from "./decode-entities.ts";

/**
 * The text of a piece of HTML, such as the description of a feed item: the
 * tags removed, the character references decoded and the spaces collapsed.
 * A feed often puts such references inside CDATA, where XML leaves them.
 */
export function htmlText(html: string): string {
  return decodeEntities(
    html.replace(/<!--[\s\S]*?-->/g, " ").replace(/<\/?[a-z][^>]*>/gi, " "),
  )
    .replace(/\s+/g, " ")
    .trim();
}
