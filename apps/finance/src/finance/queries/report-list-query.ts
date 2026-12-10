import { queryOptions } from "@tanstack/react-query";
import { reportApiClient } from "../reports/report-api-client.ts";
import { reportQuery } from "./report-query.ts";

const MINUTE = 60 * 1000;

/**
 * Every Report without its data, newest week first. Each read also marks as
 * stale every cached Report that the server has written again since, so that
 * it is fetched again.
 */
export const reportListQuery = queryOptions({
  queryKey: ["finance", "reports"],
  queryFn: async ({ client }) => {
    const reports = await reportApiClient.list();
    for (const { id, generatedAt } of reports) {
      const { queryKey } = reportQuery(id);
      const stored = client.getQueryData(queryKey);
      if (stored !== undefined && stored.generatedAt !== generatedAt) {
        void client.invalidateQueries({ queryKey, exact: true });
      }
    }
    return reports;
  },
  staleTime: 5 * MINUTE,
});
