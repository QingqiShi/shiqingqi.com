import * as stylex from "@stylexjs/stylex";
import { Text } from "@tuja/ui/components/text";
import { typeRole } from "@tuja/ui/primitives/type.stylex";
import { measure } from "@tuja/ui/tokens.stylex";
import type { ReactNode } from "react";
import { DocSection } from "#src/design-system/doc-section.tsx";

interface RuleSectionProps {
  title: string;
  /** The rule, in one or two sentences. Carries the section on its own. */
  lead: string;
  children: ReactNode;
}

/**
 * One rule on a guidance page: a heading, the rule stated in body copy, then
 * the examples that demonstrate it. Unlike `SpecimenSection`, the text is the primary
 * content rather than a caption, so it sits at body size above the specimens.
 */
export function RuleSection({ title, lead, children }: RuleSectionProps) {
  return (
    <DocSection title={title} titleCss={[typeRole.h1, styles.title]}>
      <Text tone="muted">{lead}</Text>
      {children}
    </DocSection>
  );
}

const styles = stylex.create({
  title: {
    maxInlineSize: measure.prose,
  },
});
