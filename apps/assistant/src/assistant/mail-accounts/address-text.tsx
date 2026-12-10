import { Fragment } from "react";

/**
 * A mail address that breaks after an "@" or a "." when the line is narrow, so
 * that a long address wraps between words and no word is cut at the edge.
 */
export function AddressText({ address }: { address: string }) {
  return address.split(/(?<=[@.])/).map((part, index) => (
    <Fragment key={index}>
      {index > 0 ? <wbr /> : null}
      {part}
    </Fragment>
  ));
}
