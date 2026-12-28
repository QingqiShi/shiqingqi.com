import type { FundDb } from "#src/db/types.ts";
import { requirePm } from "../agents/require-pm.ts";
import { ServerError, requireText } from "../server-error.ts";
import type { Agent } from "../types.ts";
import { sitePage } from "../ui/site-page.ts";
import { editableTexts } from "./editable-texts.ts";

/** Every position at which `passage` begins in `text`. */
function positionsOf(passage: string, text: string): number[] {
  const positions: number[] = [];
  let at = text.indexOf(passage);
  while (at !== -1) {
    positions.push(at);
    at = text.indexOf(passage, at + 1);
  }
  return positions;
}

/**
 * Replaces the one place where `oldText` stands in the texts behind a page,
 * and changes nothing else: a version keeps its number, its dates and its
 * prices. Returns the pages that show the changed text.
 */
export async function editText(
  db: FundDb,
  {
    writer,
    path,
    oldText,
    newText,
    ...editor
  }: {
    writer: Pick<Agent, "id" | "role">;
    path: string;
    oldText: string;
    newText: string;
    teamSessionId: string | null;
    today: string;
    now: Date;
  },
): Promise<{ edited: string; pages: string[] }> {
  requirePm(writer, "edit a text");
  const page = sitePage(path);
  if (page === null) {
    throw new ServerError(
      404,
      "no_page",
      `${path} is not a page that you can open.`,
    );
  }
  if (oldText === newText) {
    throw new ServerError(
      400,
      "no_change",
      "oldText and newText are the same, so nothing would change.",
    );
  }
  const texts = await editableTexts(db, page, editor);
  if (texts.length === 0) {
    throw new ServerError(
      409,
      "text_kept",
      `No text behind ${page.path} can change now. A text changes only until the session that wrote it ends, on the same day, and only through its own page: a list of several stocks, views or sessions is not one. To say something new after that, write a new version.`,
    );
  }
  const found = texts.flatMap((text) =>
    positionsOf(oldText, text.text).map((at) => ({ ...text, at })),
  );
  const whole = found.filter(({ text }) => text === oldText);
  const places = whole.length === 1 ? whole : found;
  if (places.length === 0) {
    throw new ServerError(
      404,
      "text_not_found",
      "oldText is in none of the texts behind this page. It must match a text exactly, with its Markdown. texts gives each text that can change, as it is stored.",
      {
        texts: Object.fromEntries(texts.map(({ name, text }) => [name, text])),
      },
    );
  }
  if (places.length > 1) {
    throw new ServerError(
      409,
      "text_not_unique",
      `oldText is in ${String(places.length)} places behind this page: ${places.map(({ name }) => name).join(", ")}. Give more of the words around the one to change.`,
    );
  }
  const [{ name, text, at, pages, save }] = places;
  await save(
    requireText(
      text.slice(0, at) + newText + text.slice(at + oldText.length),
      name,
    ),
  );
  return { edited: name, pages };
}
