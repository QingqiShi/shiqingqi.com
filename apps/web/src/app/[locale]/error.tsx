"use client";

import { useParams } from "next/navigation";
import { lazy, Suspense } from "react";
import { BareErrorScreen } from "#src/site-shell/bare-error-screen.tsx";
import { useReportError } from "#src/site-shell/use-report-error.ts";

// Every page loads the code of this boundary, so the full screen loads only
// when there is an error to show. The bare screen stands in while it loads, and
// stays when the load fails, because a lost connection can cause both.
const LocaleErrorScreen = lazy(() =>
  import("#src/site-shell/locale-error-screen.tsx").then(
    (module) => ({ default: module.LocaleErrorScreen }),
    () => ({ default: BareErrorScreen }),
  ),
);

/**
 * Catch-all error boundary for the [locale] segment. It renders directly below
 * [locale]/layout.tsx, so a surface whose chrome lives in a child layout (the
 * tool pages' screen, the design system's sidebar) falls back to this screen
 * of its own. The tool pages also get (with-header)/error.tsx, and the movie
 * database gets movie-database/error.tsx. Both keep their screen in place on
 * error, so users can still navigate away. This boundary is above the
 * translations, so it reads the locale from the URL.
 */
export default function LocaleError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useReportError(error);
  const params = useParams();
  const locale = params.locale === "zh" ? "zh" : "en";
  return (
    <Suspense fallback={<BareErrorScreen locale={locale} onRetry={retry} />}>
      <LocaleErrorScreen locale={locale} onRetry={retry} />
    </Suspense>
  );
}
