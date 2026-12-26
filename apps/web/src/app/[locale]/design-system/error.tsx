"use client";

import { ErrorScreen } from "#src/site-shell/error-screen.tsx";
import { useReportError } from "#src/site-shell/use-report-error.ts";

/**
 * Error boundary for the design system. It renders inside the section's
 * view (design-system/layout.tsx), so a page error leaves the sidebar (title,
 * navigation, theme and language controls) in place. Without it, errors would
 * go up to [locale]/error.tsx, which sits above the shell and would remove the
 * section's only navigation.
 */
export default function DesignSystemError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useReportError(error);
  return <ErrorScreen onRetry={retry} />;
}
