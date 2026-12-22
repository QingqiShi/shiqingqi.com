import { z } from "zod";
import { json, requireReader } from "#src/auth/signed-in-route.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { DESK_PAGES, loadDeskStamp } from "#src/fund/views/load-desk-stamp.ts";

const pageSchema = z.enum(DESK_PAGES);

/** The stamp of the page named in `page`, so that the page can tell when the team has something new for it to show. */
export async function GET(request: Request) {
  const userId = await requireReader(request);
  if (typeof userId !== "string") return userId;
  const page = pageSchema.safeParse(
    new URL(request.url).searchParams.get("page"),
  );
  if (!page.success) return json({ error: "unknown_page" }, 400);
  return json({ stamp: await loadDeskStamp(getFundDb(), page.data) });
}
