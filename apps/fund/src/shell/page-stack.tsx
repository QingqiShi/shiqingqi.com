"use client";

import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { useLocale } from "@tuja/i18n/use-locale";
import { NavigationStack } from "@tuja/ui/components/navigation-stack";
import type { ComponentProps } from "react";
import { usePageName } from "./use-page-name.ts";
import { useTrail } from "./use-trail.ts";

/** The screen of a page that another page opens. Its way back leads to that page. */
export function PageStack(
  props: Omit<ComponentProps<typeof NavigationStack>, "back">,
) {
  const locale = useLocale();
  const nameOf = usePageName();
  const before = useTrail().at(-2);
  return (
    <NavigationStack
      {...props}
      back={
        before === undefined
          ? null
          : {
              href: `${getLocalePath(before.path, locale)}${before.search}`,
              label: nameOf(before.path),
            }
      }
    />
  );
}
