import { Text } from "@tuja/ui/components/text";
import type { ReactNode } from "react";

interface DocNoteProps {
  children: ReactNode;
}

/** A qualification that follows an example — the exception, or the next layer. */
export function DocNote({ children }: DocNoteProps) {
  return (
    <Text look="bodySmall" tone="muted">
      {children}
    </Text>
  );
}
