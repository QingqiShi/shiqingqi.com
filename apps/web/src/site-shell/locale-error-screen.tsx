"use client";

import { NavigationStack } from "@tuja/ui/components/navigation-stack";
import type { ComponentProps } from "react";
import type { BareErrorScreen } from "./bare-error-screen.tsx";
import { ErrorScreen } from "./error-screen.tsx";

/** The error screen in a screen of its own, for a boundary with no chrome around it. */
export function LocaleErrorScreen({
  locale,
  onRetry,
}: ComponentProps<typeof BareErrorScreen>) {
  return (
    <NavigationStack label={locale === "zh" ? "页面出错" : "Page error"}>
      <ErrorScreen onRetry={onRetry} />
    </NavigationStack>
  );
}
