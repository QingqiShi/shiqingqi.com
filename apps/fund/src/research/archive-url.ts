import { researchFile } from "./research-file.ts";

/**
 * The address of a filing's folder in the SEC's archive under the company
 * of `cik`, or of the file `name` in it. A filing about the company that
 * another party filed, such as a Schedule 13G, is in that folder too.
 */
export function archiveUrl(
  cik: number,
  accession: string,
  name?: string,
): string {
  return `https://www.sec.gov/Archives/edgar/data/${String(cik)}/${accession.replaceAll("-", "")}/${name ?? ""}`;
}

/** The research folder's copy of the file `name` of a filing: the same folders as the SEC's archive. */
export function archiveFile(
  cik: number,
  accession: string,
  name: string,
): string {
  return researchFile(
    ["sec", "archives", String(cik), accession.replaceAll("-", "")],
    name,
  );
}
