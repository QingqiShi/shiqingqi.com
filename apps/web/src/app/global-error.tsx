"use client";

import { BareErrorScreen } from "#src/site-shell/bare-error-screen.tsx";
import { useReportError } from "#src/site-shell/use-report-error.ts";

/**
 * Global error boundary for the entire application.
 *
 * This catches errors that break the root layout itself. It must render
 * its own <html> and <body> tags since the root layout is not available.
 * Because no I18n provider exists at this level, its text is in English.
 */
export default function GlobalError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useReportError(error);
  return (
    <html lang="en" style={{ colorScheme: "light dark" }}>
      <body style={{ margin: 0 }}>
        <BareErrorScreen locale="en" onRetry={retry} />
      </body>
    </html>
  );
}
