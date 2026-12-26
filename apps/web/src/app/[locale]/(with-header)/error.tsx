"use client";

import { ErrorScreen } from "#src/site-shell/error-screen.tsx";
import { useReportError } from "#src/site-shell/use-report-error.ts";

/**
 * Error boundary for the tool pages, and through a re-export for the movie
 * database. It renders inside the segment's layout, below the header (the
 * layout renders the header as a sibling of the page), so a page error still
 * leaves the back button, theme toggle, and language picker in place. Without
 * this boundary, an error here would bubble to [locale]/error.tsx. That
 * boundary sits above the header, so the user would be stuck on a screen with
 * no way to navigate away.
 */
export default function WithHeaderError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useReportError(error);
  return <ErrorScreen onRetry={retry} />;
}
