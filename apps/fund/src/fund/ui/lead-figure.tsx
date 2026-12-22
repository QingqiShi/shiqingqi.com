import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { typeRole } from "@tuja/ui/primitives/type.stylex";
import type { ReactNode } from "react";
import type { toneOf } from "./tone-of.ts";

/** The figure that a page is about, over the line that says what it is. */
export function LeadFigure({
  figure,
  tone,
  children,
}: {
  figure: string;
  tone?: ReturnType<typeof toneOf>;
  children: ReactNode;
}) {
  return (
    <div css={stack.tight}>
      <Text as="p" tone={tone} numeric css={typeRole.display}>
        {figure}
      </Text>
      <Text as="div" tone="muted" numeric measure="none">
        {children}
      </Text>
    </div>
  );
}
