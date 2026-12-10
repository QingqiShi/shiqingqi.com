import { z } from "zod";
import { archiveUrl } from "./archive-url.ts";

const column = z.array(z.string().nullable());

const submissionsSchema = z.object({
  cik: z.union([z.string(), z.number()]),
  name: z.string(),
  sic: z.string().nullable().optional(),
  sicDescription: z.string().nullable().optional(),
  fiscalYearEnd: z.string().nullable().optional(),
  filings: z.object({
    recent: z.object({
      accessionNumber: z.array(z.string()),
      filingDate: z.array(z.string()),
      acceptanceDateTime: column,
      form: z.array(z.string()),
      reportDate: column.optional(),
      items: column.optional(),
      primaryDocument: column,
      primaryDocDescription: column.optional(),
    }),
    files: z.array(z.unknown()).default([]),
  }),
});

export interface Filing {
  form: string;
  filedOn: string;
  /** An ISO instant. */
  acceptedAt: string | null;
  reportDate: string | null;
  items: string[];
  accession: string;
  description: string | null;
  /** The file name, without the folder of the SEC's rendered view. */
  primaryDocument: string | null;
  url: string | null;
}

export interface Submissions {
  company: {
    name: string;
    /** 10 digits. */
    cik: string;
    sic: string | null;
    sicDescription: string | null;
    /** `MMDD`. */
    fiscalYearEnd: string | null;
  };
  /** The SEC's recent filings, newest first. */
  filings: Filing[];
  /** True when the SEC keeps older filings in other files, which are not read. */
  hasOlderFiles: boolean;
}

function present(value: string | null | undefined): string | null {
  return value === undefined || value === null || value === "" ? null : value;
}

/**
 * Reads the company and its recent filings from the SEC's submissions
 * answer. Throws when the answer has another shape, or when its columns
 * differ in length.
 */
export function parseSubmissions(body: string): Submissions {
  const parsed = submissionsSchema.parse(JSON.parse(body));
  const recent = parsed.filings.recent;
  const count = recent.accessionNumber.length;
  if (
    [recent.filingDate, recent.form, recent.primaryDocument].some(
      (values) => values.length !== count,
    )
  ) {
    throw new Error("The columns of the recent filings differ in length.");
  }
  const cik = Number(parsed.cik);
  const filings = recent.accessionNumber.map((accession, index): Filing => {
    const primary = present(recent.primaryDocument[index]);
    const name = primary === null ? null : primary.replace(/^.*\//, "");
    const items = present(recent.items?.[index]);
    return {
      form: recent.form[index],
      filedOn: recent.filingDate[index],
      acceptedAt: present(recent.acceptanceDateTime[index]),
      reportDate: present(recent.reportDate?.[index]),
      items: items === null ? [] : items.split(",").map((item) => item.trim()),
      accession,
      description: present(recent.primaryDocDescription?.[index]),
      primaryDocument: name,
      url: name === null ? null : archiveUrl(cik, accession, name),
    };
  });
  return {
    company: {
      name: parsed.name,
      cik: String(cik).padStart(10, "0"),
      sic: present(parsed.sic),
      sicDescription: present(parsed.sicDescription),
      fiscalYearEnd: present(parsed.fiscalYearEnd),
    },
    filings: filings.sort(
      (a, b) =>
        b.filedOn.localeCompare(a.filedOn) ||
        (b.acceptedAt ?? "").localeCompare(a.acceptedAt ?? ""),
    ),
    hasOlderFiles: parsed.filings.files.length > 0,
  };
}
