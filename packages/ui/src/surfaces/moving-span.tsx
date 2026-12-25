import type { ReactNode } from "react";
import type { StyleProp } from "../types.ts";
import { FlowBlock } from "./flow-block.tsx";

/**
 * A `span` that is a flow block only when something beside it `moves` it, so
 * that the many that stay in place cost nothing.
 *
 * @internal
 */
export function MovingSpan({
  moves,
  css,
  children,
}: {
  moves: boolean;
  css: StyleProp;
  children: ReactNode;
}) {
  return moves ? (
    <FlowBlock as="span" css={css}>
      {children}
    </FlowBlock>
  ) : (
    <span css={css}>{children}</span>
  );
}
