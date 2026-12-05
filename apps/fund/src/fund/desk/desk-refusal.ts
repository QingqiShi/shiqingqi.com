import { json } from "#src/auth/signed-in-route.ts";
import type { DeskError } from "./desk-error.ts";

/** The answer of an owner's route to a refused report: the English in `error`, `text` in each language of the site, and the fill the form changes instead, if there is one. */
export function deskRefusal(error: DeskError): Response {
  return json(
    { error: error.message, text: error.text, recorded: error.recorded },
    error.status,
  );
}
