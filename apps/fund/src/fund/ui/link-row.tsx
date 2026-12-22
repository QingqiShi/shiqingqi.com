"use client";

import { Text } from "@tuja/ui/components/text";
import { PathRow, type PathRowProps } from "./path-row.tsx";

/** A row that opens the page that it names. */
export function LinkRow({ children, ...row }: Omit<PathRowProps, "css">) {
  return (
    <PathRow {...row}>
      <Text as="span" look="body" weight="semibold">
        {children}
      </Text>
    </PathRow>
  );
}
