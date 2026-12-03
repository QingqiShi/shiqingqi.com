"use client";

import { Button } from "@tuja/ui/components/button";
import type { ReactNode } from "react";
import { ExternalLinkIndicator } from "./external-link-indicator.tsx";

/** A small `Button` link to another site, in a new tab. */
export function ExternalButton({
  href,
  icon,
  look,
  hideLabelOnMobile,
  children,
}: {
  href: string;
  icon: ReactNode;
  look: "outline" | "ghost";
  hideLabelOnMobile?: boolean;
  children: ReactNode;
}) {
  return (
    <Button
      href={href}
      target="_blank"
      rel="noreferrer noopener"
      look={look}
      size="sm"
      icon={icon}
      hideLabelOnMobile={hideLabelOnMobile}
      trailing={<ExternalLinkIndicator />}
    >
      {children}
    </Button>
  );
}
