import { z } from "zod";

const indexSchema = z.object({
  directory: z.object({
    item: z.array(
      z.looseObject({
        name: z.string(),
        size: z.union([z.string(), z.number()]).optional(),
        "last-modified": z.string().optional(),
      }),
    ),
  }),
});

export interface FilingFile {
  name: string;
  /** In bytes; null when the index gives none. */
  size: number | null;
  /** The SEC's time in New York, as the index gives it, with no zone. */
  lastModified: string | null;
  url: string;
}

/** Reads the files of a filing from its `index.json` at `indexUrl`. Throws when the answer is not an index. */
export function parseFilingIndex(body: string, indexUrl: string): FilingFile[] {
  return indexSchema
    .parse(JSON.parse(body))
    .directory.item.map(({ name, size, "last-modified": lastModified }) => {
      const bytes = size === undefined || size === "" ? NaN : Number(size);
      return {
        name,
        size: Number.isFinite(bytes) ? bytes : null,
        lastModified: lastModified ?? null,
        url: new URL(encodeURIComponent(name), indexUrl).toString(),
      };
    });
}
