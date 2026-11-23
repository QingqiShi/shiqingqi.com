import { z } from "zod";

const SUCCEEDED = "REQUEST_SUCCEEDED";

const statusSchema = z.object({
  status: z.string(),
  message: z.array(z.string()).default([]),
});

const resultsSchema = z.object({
  Results: z.object({
    series: z.array(
      z.object({
        seriesID: z.string(),
        data: z.array(
          z.object({
            year: z.string(),
            period: z.string(),
            periodName: z.string(),
            value: z.string(),
            footnotes: z
              .array(z.object({ text: z.string().nullish() }).nullable())
              .default([]),
          }),
        ),
      }),
    ),
  }),
});

export interface BlsPoint {
  year: string;
  /** As the source gives it, such as `M10`. */
  period: string;
  periodName: string;
  /** Null when the source gives no number, such as `-` for a month it did not publish. */
  value: number | null;
  footnotes?: string[];
}

export interface BlsAnswer {
  /** What the source said besides the data, such as a series with no data for a year. */
  messages: string[];
  series: Map<string, BlsPoint[]>;
}

/**
 * The series of an answer of the BLS public data interface, newest point
 * first as the source gives them. An answer whose status is not
 * `REQUEST_SUCCEEDED` throws: it is a failed fetch.
 */
export function parseBls(body: string): BlsAnswer {
  const json: unknown = JSON.parse(body);
  const { status, message } = statusSchema.parse(json);
  if (status !== SUCCEEDED) {
    throw new Error(
      `The BLS interface answered ${status}${message.length === 0 ? "" : `: ${message.join(" ")}`}`,
    );
  }
  const { Results } = resultsSchema.parse(json);
  return {
    messages: message,
    series: new Map(
      Results.series.map((series) => [
        series.seriesID,
        series.data.map((point): BlsPoint => {
          const value = Number(point.value);
          const footnotes = point.footnotes
            .map((footnote) => footnote?.text?.trim() ?? "")
            .filter((text) => text !== "");
          return {
            year: point.year,
            period: point.period,
            periodName: point.periodName,
            value:
              point.value.trim() !== "" && Number.isFinite(value)
                ? value
                : null,
            ...(footnotes.length === 0 ? {} : { footnotes }),
          };
        }),
      ]),
    ),
  };
}
