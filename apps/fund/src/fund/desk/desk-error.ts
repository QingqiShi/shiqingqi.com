import type { SupportedLocale } from "@tuja/i18n/types";

/** What the owner reads, in each language of the site. */
export type DeskText = Record<SupportedLocale, string>;

/**
 * A report of the owner that the desk refuses. `status` is the HTTP status
 * for it; `text` says why in each language of the site, and the message is
 * its English.
 */
export class DeskError extends Error {
  readonly status: 400 | 404 | 409 | 502;
  readonly text: DeskText;

  constructor(status: 400 | 404 | 409 | 502, text: DeskText) {
    super(text.en);
    this.name = "DeskError";
    this.status = status;
    this.text = text;
  }
}
