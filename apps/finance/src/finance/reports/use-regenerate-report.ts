import { useQueryClient } from "@tanstack/react-query";
import { t } from "@tuja/i18n";
import { useToast } from "@tuja/ui/components/toast-provider";
import { useState } from "react";
import { withPending } from "../shell/with-pending.ts";
import { reportApiClient } from "./report-api-client.ts";

/**
 * Asks the server to build a Report again (last week's when `periodEnd` is
 * left out), then fetches the list and that Report again. Resolves to the
 * Report's id, or null when it failed.
 */
export function useRegenerateReport() {
  const queryClient = useQueryClient();
  const showToast = useToast();
  const [pending, setPending] = useState(false);
  const failed = t({
    en: "The report could not be made. Try again when you are online.",
    zh: "周报未能生成，请联网后重试。",
  });

  async function regenerate(periodEnd?: string): Promise<string | null> {
    return withPending(setPending, async () => {
      try {
        const result = await reportApiClient.regenerate(periodEnd);
        await queryClient.invalidateQueries({
          queryKey: ["finance", "report", result.id],
        });
        await queryClient.invalidateQueries({
          queryKey: ["finance", "reports"],
        });
        return result.id;
      } catch {
        showToast({ message: failed });
        return null;
      }
    });
  }

  return { regenerate, pending };
}
