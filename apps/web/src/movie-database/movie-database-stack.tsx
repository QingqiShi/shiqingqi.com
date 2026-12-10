"use client";

import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import type { SupportedLocale } from "@tuja/i18n/types";
import { NavigationStack } from "@tuja/ui/components/navigation-stack";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import {
  usePathname,
  useRouter,
  useSelectedLayoutSegments,
} from "next/navigation";
import { useSyncExternalStore, type ReactNode } from "react";
import { useBackOverride } from "#src/site-shell/back-override-provider.tsx";

const subscribeToNothing = () => () => {};

/**
 * The URL's query string at this render. `useSearchParams` would make a page
 * that Next prerenders wait for the browser. Only the open chat needs the
 * query string, and the user opens it after the page has loaded.
 */
function useSearchNow() {
  return useSyncExternalStore(
    subscribeToNothing,
    () => window.location.search,
    () => "",
  );
}

interface MovieDatabaseStackProps {
  locale: SupportedLocale;
  /** The site's theme and language controls. */
  toolbar: ReactNode;
  children: ReactNode;
}

/**
 * The navigation stack of the movie database. Back from the list goes to the
 * home page. Back from a title goes to the list, and so does back from the
 * open chat.
 */
export function MovieDatabaseStack({
  locale,
  toolbar,
  children,
}: MovieDatabaseStackProps) {
  const isTitle = useSelectedLayoutSegments().some(
    (segment) => !segment.startsWith("("),
  );
  const label = t({ en: "Movie database", zh: "影视数据库" });
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchNow();
  // While the chat is open, back closes it and stays on the list. The back
  // link then points to the URL that is already showing, so the stack replaces
  // that entry.
  const { hasBackOverride, triggerBack } = useBackOverride();
  const here = `${pathname}${search}`;
  return (
    <NavigationStack
      label={label}
      css={pageColumn.wide}
      toolbar={toolbar}
      flush
      replace={(href) => {
        if (hasBackOverride) {
          triggerBack();
        } else {
          router.replace(href);
        }
      }}
      back={
        hasBackOverride
          ? { href: here, label }
          : isTitle
            ? { href: getLocalePath("/movie-database", locale), label }
            : {
                href: getLocalePath("/", locale),
                label: t({ en: "Home", zh: "首页" }),
              }
      }
    >
      {children}
    </NavigationStack>
  );
}
