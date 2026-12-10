import { mkdir, open, readdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import {
  parseForm13fDataSets,
  type Form13fDataSet,
} from "./parse-form13f-data-sets.ts";
import { readDocument } from "./read-document.ts";
import { inFolder } from "./read-documents.ts";
import { readSchedule13Cusip } from "./read-schedule13-cusip.ts";
import { readSecCompany } from "./read-sec-company.ts";
import { requireSec } from "./require-sec.ts";
import { ResearchError } from "./research-error.ts";
import {
  absolutePath,
  partName,
  relativeMessage,
  researchFile,
} from "./research-file.ts";
import type { SourceFailure } from "./source-failure.ts";
import type { ResearchContext } from "./types.ts";
import { unzipFiles } from "./unzip-files.ts";

const DATA_SETS_URL =
  "https://www.sec.gov/data-research/sec-markets-data/form-13f-data-sets";
const FOLDER = ["sec", "13f"];
const LEFT_OUT = "SIGNATURE.tsv";
const HEADER_TABLES = ["INFOTABLE.tsv", "COVERPAGE.tsv", "SUBMISSION.tsv"];
const ZIP_NAME = "data-set.zip";
const HEADER_BYTES = 1 << 16;
// A download that stopped, for example because its process ended, leaves its
// temporary folder behind. A download takes minutes, so a folder older than
// this is no longer in use.
const STALE_PART_MS = 24 * 60 * 60 * 1000;
const RETRY = "call get_institutional_holdings again later";

// Each process downloads and unzips each data set once, even when calls
// arrive at the same time.
const unpacking = new Map<string, Promise<void>>();

export interface CusipFound {
  cusip: string;
  /** The other CUSIPs that the same filing names, which are not used. */
  otherCusips: string[];
  /** The class of securities the filing is about, as filed. */
  classTitle: string | null;
  issuerName: string | null;
  /** The Schedule 13G or 13D that names the CUSIP. */
  filing: { form: string; accession: string; filedOn: string };
  files: string[];
}

export interface InstitutionalHoldingsRead {
  period: string;
  dataSet: {
    fileName: string;
    label: string;
    url: string;
    filedFrom: string;
    filedTo: string;
  };
  /** The folder of the data set's files, relative to the research folder. */
  folder: string;
  files: { file: string; bytes: number }[];
  /** By table: the names of its columns, from its first line. */
  columns: Record<string, string[]>;
  /** The raw file of the SEC's page of data sets. */
  dataSetsFile: string;
  note: string;
  /** By symbol, with `symbols`: its CUSIP, or why none was found. */
  cusips?: Record<string, CusipFound | { error: string }>;
  fetchFailures?: SourceFailure[];
}

function chooseDataSet(
  sets: Form13fDataSet[],
  period: string | undefined,
): Form13fDataSet & { period: string } {
  const published = sets.flatMap((set) =>
    set.period === null ? [] : [{ ...set, period: set.period }],
  );
  if (published.length === 0) {
    throw new ResearchError(
      "source_unavailable",
      "The SEC's page of Form 13F data sets lists no data set with a quarter's reports. Try again later.",
    );
  }
  const newest = published[0];
  const oldest = published[published.length - 1];
  if (period === undefined) return newest;
  const chosen = published.find((set) => set.period === period);
  if (chosen) return chosen;
  if (period > newest.period) {
    throw new ResearchError(
      "period_not_published",
      `The SEC has not yet published the Form 13F data set with the reports for the quarter that ended on ${period}. The newest period that can be asked for is ${newest.period} (${newest.label}). Leave out period to read it.`,
    );
  }
  throw new ResearchError(
    "period_not_published",
    `No Form 13F data set of the SEC holds the reports for the quarter that ended on ${period}. The oldest period that can be asked for is ${oldest.period}, the newest ${newest.period}.`,
  );
}

function note(set: Form13fDataSet & { period: string }, folder: string) {
  return [
    `The Form 13F reports of institutional investment managers from the SEC's data set ${set.fileName} (${set.label}), which holds the reports filed from ${set.filedFrom} to ${set.filedTo}, as tab-separated files in ${folder}. ${LEFT_OUT} is left out.`,
    "INFOTABLE.tsv, one line for each holding, is about 400 MB and 3.8 million lines: process it with code, line by line, and never read it whole.",
    "Its rows are keyed by CUSIP, not by ticker, and some CUSIPs are in lower case or padded with spaces: compare them trimmed and in capitals.",
    `The file mixes report periods: keep the filings whose PERIODOFREPORT in SUBMISSION.tsv is the period you want (written like 30-JUN-2026), joined on ACCESSION_NUMBER.`,
    "An amendment has ISAMENDMENT Y in COVERPAGE.tsv, and AMENDMENTTYPE RESTATEMENT, which replaces the manager's earlier report, or NEW HOLDINGS, which adds rows to it.",
    "The numbers are as each manager filed them and can hold errors, such as shares and value in the wrong columns. VALUE is in US dollars; reports filed before 3 January 2023 gave it in thousands.",
    `The holdings are as of the period's date and are filed up to 45 days later, so they can be old. Reports and amendments filed after ${set.filedTo} are not in this data set.`,
    "A row with PUTCALL Put or Call is an option, not shares.",
  ].join(" ");
}

async function isFolder(file: string): Promise<boolean> {
  try {
    return (await stat(file)).isDirectory();
  } catch {
    return false;
  }
}

async function removeStaleParts(parent: string): Promise<void> {
  for (const name of await readdir(parent)) {
    if (!name.endsWith(".part")) continue;
    const file = path.join(parent, name);
    const modified = await stat(file).then(
      ({ mtimeMs }) => mtimeMs,
      () => null,
    );
    if (modified !== null && Date.now() - modified > STALE_PART_MS) {
      await rm(file, { recursive: true, force: true });
    }
  }
}

/**
 * Downloads the data set to a temporary folder next to `target`, writes
 * its files there, deletes the zip, and only then renames the folder to
 * `target`. A folder named `target` is therefore always complete.
 */
async function unpack(
  { dir }: { dir: string },
  {
    target,
    set,
    download,
  }: {
    target: string;
    set: Form13fDataSet;
    download: (url: string, file: string) => Promise<void>;
  },
): Promise<void> {
  const parent = path.dirname(target);
  await mkdir(parent, { recursive: true });
  await removeStaleParts(parent);
  const part = partName(target);
  await mkdir(part);
  try {
    const zip = path.join(part, ZIP_NAME);
    try {
      await download(set.url, zip);
    } catch (error) {
      throw new ResearchError(
        "source_unavailable",
        `The SEC's data set ${set.fileName} could not be downloaded (${relativeMessage(error, dir)}). Try again later.`,
      );
    }
    try {
      await unzipFiles(zip, part, {
        skip: (name) => name === LEFT_OUT || name === ZIP_NAME,
      });
    } catch (error) {
      throw new ResearchError(
        "source_unavailable",
        `The SEC's data set ${set.fileName} could not be unzipped (${relativeMessage(error, dir)}). Try again later.`,
      );
    }
    await rm(zip);
    try {
      await rename(part, target);
    } catch (error) {
      if (!(await isFolder(target))) throw error;
    }
  } finally {
    await rm(part, { recursive: true, force: true });
  }
}

async function firstLine(file: string): Promise<string> {
  const handle = await open(file, "r");
  try {
    const buffer = new Uint8Array(HEADER_BYTES);
    const { bytesRead } = await handle.read(buffer, 0, HEADER_BYTES, 0);
    const text = new TextDecoder().decode(buffer.subarray(0, bytesRead));
    return text.split("\n")[0].replace(/\r$/, "");
  } finally {
    await handle.close();
  }
}

async function findCusips(
  context: ResearchContext,
  symbols: readonly string[],
): Promise<{
  cusips: Record<string, CusipFound | { error: string }>;
  fetchFailures: SourceFailure[];
}> {
  const cusips: Record<string, CusipFound | { error: string }> = {};
  const fetchFailures: SourceFailure[] = [];
  for (const symbol of symbols) {
    try {
      const company = await readSecCompany(context, symbol);
      const found = await readSchedule13Cusip(context, {
        company,
        retry: RETRY,
      });
      fetchFailures.push(...company.fetchFailures, ...found.fetchFailures);
      cusips[symbol] = {
        cusip: found.cusip,
        otherCusips: found.otherCusips,
        classTitle: found.classTitle,
        issuerName: found.issuerName,
        filing: found.filing,
        files: [company.tickersFile, ...found.files],
      };
    } catch (error) {
      if (!(error instanceof ResearchError)) throw error;
      cusips[symbol] = { error: error.message };
    }
  }
  return {
    cusips,
    fetchFailures: [
      ...new Map(
        fetchFailures.map((failure) => [
          `${failure.source} ${failure.key}`,
          failure,
        ]),
      ).values(),
    ],
  };
}

/**
 * Puts the files of the SEC's Form 13F data set in the research folder: the
 * data set with the reports for the quarter that ended on `period` (the
 * newest published quarter by default). It downloads the data set once,
 * unzips every table except `SIGNATURE.tsv`, and deletes the zip. With
 * `symbols`, it also finds each company's CUSIP, from a holder's Schedule
 * 13G or 13D about that company, so that the company's rows can be found.
 */
export async function readInstitutionalHoldings(
  context: ResearchContext,
  { period, symbols }: { period?: string; symbols?: readonly string[] },
): Promise<InstitutionalHoldingsRead> {
  const { dir, provider } = context;
  const sec = requireSec(provider);
  const download = provider.secDownload;
  if (!download)
    throw new Error("The provider reaches the SEC without downloads.");
  const { document: page, fetchFailures: pageFailures } = await readDocument(
    context,
    {
      source: "sec_13f_data_sets",
      key: "data-sets",
      file: researchFile(FOLDER, "data-sets.html"),
      policy: "daily",
      fetch: () => sec(DATA_SETS_URL),
      parse: (body) => parseForm13fDataSets(body, DATA_SETS_URL),
      what: "the SEC's list of Form 13F data sets",
      retry: RETRY,
    },
  );
  const set = chooseDataSet(page.data, period);
  const folder = researchFile(FOLDER, set.period);
  const target = absolutePath(dir, folder);
  const { files, columns } = await inFolder(dir, async () => {
    if (!(await isFolder(target))) {
      let running = unpacking.get(target);
      if (!running) {
        running = unpack(context, { target, set, download }).finally(() =>
          unpacking.delete(target),
        );
        unpacking.set(target, running);
      }
      await running;
    }
    const names = (await readdir(target)).sort();
    return {
      files: await Promise.all(
        names.map(async (name) => ({
          file: `${folder}/${name}`,
          bytes: (await stat(path.join(target, name))).size,
        })),
      ),
      columns: Object.fromEntries(
        await Promise.all(
          HEADER_TABLES.filter((name) => names.includes(name)).map(
            async (name): Promise<[string, string[]]> => [
              name,
              (await firstLine(path.join(target, name))).split("\t"),
            ],
          ),
        ),
      ),
    };
  });
  const found =
    symbols === undefined ? undefined : await findCusips(context, symbols);
  const fetchFailures = [...pageFailures, ...(found?.fetchFailures ?? [])];
  return {
    period: set.period,
    dataSet: {
      fileName: set.fileName,
      label: set.label,
      url: set.url,
      filedFrom: set.filedFrom,
      filedTo: set.filedTo,
    },
    folder,
    files,
    columns,
    dataSetsFile: page.file,
    note:
      found === undefined
        ? note(set, folder)
        : `${note(set, folder)} Each CUSIP in cusips comes from a holder's Schedule 13G or 13D about the company and names one class of its securities: a company with more than one class (two tickers) gets the same CUSIP for each ticker, so compare NAMEOFISSUER and TITLEOFCLASS in the rows with the class you want.`,
    ...(found === undefined ? {} : { cusips: found.cusips }),
    ...(fetchFailures.length === 0 ? {} : { fetchFailures }),
  };
}
