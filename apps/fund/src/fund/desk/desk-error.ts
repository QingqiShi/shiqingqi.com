import type { SupportedLocale } from "@tuja/i18n/types";

/** What the owner reads, in each language of the site. */
export type DeskText = Record<SupportedLocale, string>;

/** A recorded fill that a form changes: its id and the commission recorded. */
export interface RecordedFill {
  fillId: string;
  fee: number;
}

/**
 * A report of the owner that the desk refuses. `status` is the HTTP status
 * for it; `text` says why in each language of the site, and the message is
 * its English. `recorded` is a fill recorded since the form opened, which
 * the form then changes instead.
 */
export class DeskError extends Error {
  readonly status: 400 | 404 | 409 | 502;
  readonly text: DeskText;
  readonly recorded?: RecordedFill;

  constructor(
    status: 400 | 404 | 409 | 502,
    text: DeskText,
    recorded?: RecordedFill,
  ) {
    super(text.en);
    this.name = "DeskError";
    this.status = status;
    this.text = text;
    this.recorded = recorded;
  }
}
