import { readFile, stat } from "node:fs/promises";
import { fetchDue } from "./fetch-due.ts";
import { parseSpdrHoldings, type SpdrHoldings } from "./parse-spdr-holdings.ts";
import { inFolder } from "./read-documents.ts";
import { ResearchError } from "./research-error.ts";
import {
  absolutePath,
  relativeMessage,
  writeAtomically,
} from "./research-file.ts";
import type { ResearchContext } from "./types.ts";

/** The daily holdings file that State Street publishes for its SPDR fund `fund`, such as `spy`. */
export function spdrHoldingsUrl(fund: string): string {
  return `https://www.ssga.com/us/en/intermediary/library-content/products/fund-data/etfs/us/holdings-daily-us-en-${fund}.xlsx`;
}

export type StoredHoldings =
  | {
      holdings: SpdrHoldings;
      file: string;
      fetchedAt: string;
      /** Why a due fetch failed, when the answer is the stored copy. */
      failed: string | null;
    }
  | { holdings: null; file: string; failed: string };

async function stored(
  file: string,
): Promise<{ bytes: Uint8Array; fetchedAt: Date } | null> {
  try {
    const { mtime } = await stat(file);
    return { bytes: new Uint8Array(await readFile(file)), fetchedAt: mtime };
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return null;
    }
    throw error;
  }
}

/**
 * The holdings of the SPDR fund `fund` as its manager publishes them each
 * day, kept as the raw spreadsheet `ssga/<fund>-holdings.xlsx` and fetched
 * again under the rule of `fetchDue`.
 */
export async function readSpdrHoldings(
  { dir, provider, now }: ResearchContext,
  { fund, refresh }: { fund: string; refresh: boolean },
): Promise<StoredHoldings> {
  const file = `ssga/${fund}-holdings.xlsx`;
  const absolute = absolutePath(dir, file);
  let copy = await inFolder(dir, () => stored(absolute));
  let failed: string | null = null;
  if (refresh || fetchDue(copy?.fetchedAt ?? null, now)) {
    try {
      const bytes = await provider.getBytes(spdrHoldingsUrl(fund));
      parseSpdrHoldings(bytes);
      await inFolder(dir, () => writeAtomically(absolute, bytes, now));
      copy = { bytes, fetchedAt: now };
    } catch (error) {
      if (error instanceof ResearchError) throw error;
      failed = relativeMessage(error, dir);
    }
  }
  if (!copy) return { holdings: null, file, failed: failed ?? "no file" };
  return {
    holdings: parseSpdrHoldings(copy.bytes),
    file,
    fetchedAt: copy.fetchedAt.toISOString(),
    failed,
  };
}
