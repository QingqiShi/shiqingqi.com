"use client";

import { Link } from "@tuja/next-links/link";
import {
  NavigationStack,
  type SplitViewBackLink,
} from "@tuja/ui/components/navigation-stack";
import type { StyleProp } from "@tuja/ui/types";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";

/**
 * A single-pane page with a back link above its title. It is the same back
 * link that a settings section and a report show on a phone. When the page was
 * opened from `back`, the link goes back in history. Otherwise it replaces the
 * page with `back`, so that the browser's Back button does not return here.
 */
export function PageWithBack({
  label,
  back,
  css,
  children,
}: {
  label: string;
  back: SplitViewBackLink;
  css?: StyleProp;
  children: ReactNode;
}) {
  const router = useRouter();
  return (
    <NavigationStack
      label={label}
      back={back}
      linkComponent={Link}
      css={css}
      replace={(href) => {
        router.replace(href);
      }}
    >
      {children}
    </NavigationStack>
  );
}
