import { Section } from "@tuja/ui/components/section";
import { Text } from "@tuja/ui/components/text";
import type { ReactNode } from "react";

/** A paragraph at reading size under a small label, for prose on a page of its own. */
export function LabelledText({
  title,
  description,
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Section title={title} description={description}>
      <Text>{children}</Text>
    </Section>
  );
}
