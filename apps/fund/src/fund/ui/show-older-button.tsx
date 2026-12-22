"use client";

import { t } from "@tuja/i18n";
import { Button } from "@tuja/ui/components/button";
import { usePathname, useRouter } from "next/navigation";
import { useTransition } from "react";

/** Loads the page again with more rows of its list, in place: the reader keeps their scroll position. `show` is how many. */
export function ShowOlderButton({ show }: { show: number }) {
  const router = useRouter();
  const pathname = usePathname();
  const [isLoading, startLoading] = useTransition();
  return (
    <div>
      <Button
        look="outline"
        loading={isLoading}
        onClick={() => {
          startLoading(() => {
            router.replace(`${pathname}?show=${String(show)}`, {
              scroll: false,
            });
          });
        }}
      >
        {t({ en: "Show older", zh: "看更早的" })}
      </Button>
    </div>
  );
}
