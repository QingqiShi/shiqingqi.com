import { captureException } from "@tuja/analytics/capture-exception";
import { useEffect } from "react";

/**
 * An error boundary calls this, not the screen that it shows. One boundary can
 * show two screens for the same error, and the error must be reported once.
 */
export function useReportError(error: Error & { digest?: string }) {
  useEffect(() => {
    console.error("Page error:", error);
    captureException(error);
  }, [error]);
}
