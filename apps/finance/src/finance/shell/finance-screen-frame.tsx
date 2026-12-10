"use client";

import { NavigationStack } from "@tuja/ui/components/navigation-stack";
import type { ReactNode } from "react";
import { FinanceAddButton } from "./finance-add-button.tsx";

interface FinanceScreenFrameProps {
  label: string;
  children: ReactNode;
}

/** A single-pane Finance screen with the Add action. The screen and its skeleton both use it. */
export function FinanceScreenFrame({
  label,
  children,
}: FinanceScreenFrameProps) {
  return (
    <NavigationStack label={label} accessory={<FinanceAddButton />}>
      {children}
    </NavigationStack>
  );
}
