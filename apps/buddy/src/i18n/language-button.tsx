"use client";

import { TranslateIcon } from "@phosphor-icons/react/dist/ssr/Translate";
import { Button } from "@tuja/ui/components/button";
import type { ComponentProps } from "react";
import { useOtherLocale } from "./use-other-locale.ts";

/** Switches the page to the other language. Its label is in that language, for a reader who cannot read this one. */
export function LanguageButton({
  bleed,
}: Pick<ComponentProps<typeof Button>, "bleed">) {
  const { locale, name, switchLocale } = useOtherLocale();
  return (
    <Button
      look="ghost"
      size="sm"
      bleed={bleed}
      icon={<TranslateIcon weight="bold" role="presentation" />}
      lang={locale}
      onClick={switchLocale}
    >
      {name}
    </Button>
  );
}
