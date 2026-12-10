import { json } from "#src/auth/signed-in-route.ts";
import type { DeskError } from "./desk-error.ts";

/** The response of a user's route when the desk denies what the user submitted. `error` is the English message, `text` is the message in each language of the site, and `recorded` is the fill that the form edits instead, when there is one. */
export function deskDenied(error: DeskError): Response {
  return json(
    { error: error.message, text: error.text, recorded: error.recorded },
    error.status,
  );
}
