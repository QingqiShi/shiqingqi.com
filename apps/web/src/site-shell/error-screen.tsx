"use client";

import * as stylex from "@stylexjs/stylex";
import { Button } from "@tuja/ui/components/button";
import { Text } from "@tuja/ui/components/text";
import { align, justify } from "@tuja/ui/primitives/flex.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { typeRole } from "@tuja/ui/primitives/type.stylex";
import { space } from "@tuja/ui/tokens.stylex";
import { useParams } from "next/navigation";
import { errorCopy } from "./error-copy.ts";

interface ErrorScreenProps {
  onRetry: () => void;
}

export function ErrorScreen({ onRetry }: ErrorScreenProps) {
  const params = useParams();
  const strings = params.locale === "zh" ? errorCopy.zh : errorCopy.en;

  return (
    <div
      css={[stack.item, align.center, justify.center, styles.container]}
      role="alert"
    >
      <div css={stack.tight}>
        <h1 css={[typeRole.fluidH1, styles.heading]}>{strings.heading}</h1>
        <Text tone="muted" measure="none">
          {strings.description}
        </Text>
      </div>
      <Button look="primary" onClick={onRetry}>
        {strings.retry}
      </Button>
    </div>
  );
}

const styles = stylex.create({
  container: {
    minHeight: "60dvh",
    textAlign: "center",
    padding: space._4,
  },
  heading: {
    margin: 0,
  },
});
