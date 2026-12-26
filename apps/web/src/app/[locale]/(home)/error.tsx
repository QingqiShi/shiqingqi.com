"use client";

import { ErrorScreen } from "#src/site-shell/error-screen.tsx";
import { useReportError } from "#src/site-shell/use-report-error.ts";

/**
 * Error boundary for the home surface. It renders inside the home layout's
 * SiteHeaderFooterLayout — under the floating header controls and above the
 * footer — so a page error keeps the back, theme, and language controls in
 * place.
 */
export default function HomeError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useReportError(error);
  return <ErrorScreen onRetry={retry} />;
}
