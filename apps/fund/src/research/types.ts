/**
 * The research sources. Each method returns an answer, or writes a
 * download, exactly as the source sent it, so that the research folder keeps
 * it unchanged and a test can replay a recorded answer.
 */
export interface SourceProvider {
  /** The bytes a server answers to a GET of `url`, such as a spreadsheet. It throws on an HTTP error. */
  getBytes: (url: string) => Promise<Uint8Array>;
  /**
   * The text that the SEC's EDGAR answers to a GET of `url` on `www.sec.gov`
   * or `data.sec.gov`. Throws on an HTTP error. Null when there is no
   * identity to send to the SEC, in which case the SEC must not be called.
   */
  sec: ((url: string) => Promise<string>) | null;
  /**
   * Downloads the SEC's file at `url`, such as a zip of about 100 MB, to the
   * absolute path `file`, and throws when the download is not complete.
   * Null when `sec` is null.
   */
  secDownload: ((url: string, file: string) => Promise<void>) | null;
}

/** What a research tool runs with. */
export interface ResearchContext {
  /** The absolute path of the research folder. */
  dir: string;
  provider: SourceProvider;
  now: Date;
}

/** Which raw file an answer used. */
export interface DocumentRef {
  source: string;
  key: string;
  /** The path of the raw file, relative to the research folder. */
  file: string;
  /** An ISO instant: the file's modification time. */
  fetchedAt: string;
}
