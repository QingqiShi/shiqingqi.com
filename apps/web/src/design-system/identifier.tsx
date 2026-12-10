import { Fragment } from "react";

function isUpper(character: string) {
  return character >= "A" && character <= "Z";
}

function isLowerOrDigit(character: string) {
  return (
    (character >= "a" && character <= "z") ||
    (character >= "0" && character <= "9")
  );
}

/**
 * Cuts an identifier at its seams: after the `.` of a group prefix, and before
 * a camelCase capital. `_` is not a seam. It only introduces a step suffix
 * (`weight_1`, `_00`), and breaking there would strand the number away from the
 * word it belongs to. Scanned by hand, because lookbehind is unsupported in
 * browsers that the default Browserslist target still includes.
 */
function splitAtSeams(name: string) {
  const chunks: { text: string; at: number }[] = [];
  let start = 0;
  for (let index = 1; index < name.length; index += 1) {
    const previous = name[index - 1];
    const current = name[index];
    const endsGroupPrefix = previous === ".";
    const startsCamelHump = isLowerOrDigit(previous) && isUpper(current);
    if (endsGroupPrefix || startsCamelHump) {
      chunks.push({ text: name.slice(start, index), at: start });
      start = index;
    }
  }
  chunks.push({ text: name.slice(start), at: start });
  return chunks;
}

interface IdentifierProps {
  /** A token name, prop name, or component name — never prose. */
  children: string;
}

/**
 * An identifier (a token name, a prop name or a Phosphor component name) with
 * `<wbr>` line-break points at its own seams. A name too long for its card
 * then breaks at `color.` / `bg` / `Control` / `Selected`, not mid-word or at
 * an ellipsis. On these pages the name is what a reader came to copy, so it
 * must stay intact when it wraps.
 */
export function Identifier({ children }: IdentifierProps) {
  return (
    <span>
      {splitAtSeams(children).map(({ text, at }) => (
        <Fragment key={at}>
          {at > 0 ? <wbr /> : null}
          {text}
        </Fragment>
      ))}
    </span>
  );
}
