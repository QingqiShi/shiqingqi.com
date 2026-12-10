import { queryOptions } from "@tanstack/react-query";
import { ApiError } from "@tuja/auth-ui/api-error";
import { reportApiClient } from "../reports/report-api-client.ts";
import { reportApiSchemas } from "../reports/report-api-schemas.ts";

const HOUR = 60 * 60 * 1000;

/** One Report with its data. When the stored Report has an older data version, it is rebuilt first. */
export const reportQuery = (id: string) =>
  queryOptions({
    queryKey: ["finance", "report", id],
    queryFn: async () => {
      try {
        return await reportApiClient.getReport(id);
      } catch (error) {
        const outdated = reportApiSchemas.outdated.safeParse(
          error instanceof ApiError ? error.body : null,
        );
        if (!outdated.success) throw error;
        await reportApiClient.regenerate(outdated.data.periodEnd);
        return reportApiClient.getReport(id);
      }
    },
    staleTime: HOUR,
  });
