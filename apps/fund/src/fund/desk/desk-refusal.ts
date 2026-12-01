import { json } from "#src/auth/signed-in-route.ts";
import type { DeskError } from "./desk-error.ts";

/** The answer of an owner's route to a refused report: the English in `error`, and `text` in each language of the site. */
export function deskRefusal(error: DeskError): Response {
  return json({ error: error.message, text: error.text }, error.status);
}
