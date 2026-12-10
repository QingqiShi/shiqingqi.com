import type { SupportedLocale } from "@tuja/i18n/types";

/** The text that the user reads, in each language of the site. */
export type DeskText = Record<SupportedLocale, string>;

/** A fill that is already recorded, and that a form edits: its id and its commission. */
export interface RecordedFill {
  fillId: string;
  fee: number;
}

/**
 * Thrown when the desk denies what the user submitted. `status` is the HTTP
 * status of the denial. `text` says why in each language of the site, and
 * `message` is its English. `recorded` is a fill that was recorded after the
 * form opened; the form then edits that fill instead.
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
