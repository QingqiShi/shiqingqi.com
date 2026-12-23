import { z } from "zod";
import { answer, type ToolAnswer } from "./answer.ts";
import { photographPages, type PageAccess } from "./photograph-pages.ts";

const draftAnswerSchema = z.object({
  draft: z.object({}),
  pages: z.array(
    z.object({
      title: z.string(),
      path: z.string(),
      unfold: z.boolean().optional(),
    }),
  ),
});

const INTRO =
  "Nothing is saved. These are the investor's pages on a phone, with your text in place. A picture shows up to four phone screens side by side: each goes on where the one to its left ends.";

/**
 * The pictures of the pages that show a draft, when `body` is the server's
 * answer to one; undefined for any other answer. A failure of the browser is
 * an answer for the agent, because the agent can work without the pictures.
 */
export async function showDraft(
  body: unknown,
  access: PageAccess,
  log: (line: string) => void,
): Promise<ToolAnswer | undefined> {
  const drafted = draftAnswerSchema.safeParse(body);
  if (!drafted.success) return undefined;
  const { pages } = drafted.data;
  try {
    const photographed = await photographPages(access, pages);
    return {
      content: [
        { type: "text", text: INTRO },
        ...photographed.flatMap(({ screens, pictures, cut }, index) => [
          {
            type: "text" as const,
            text: `${pages[index].title}: ${screens.toFixed(1)} phone screens long.${cut ? " The pictures show its first part." : ""}`,
          },
          ...pictures.map((data) => ({
            type: "image" as const,
            data,
            mimeType: "image/png",
          })),
        ]),
      ],
    };
  } catch (error) {
    log(
      `   (the pages of a draft could not be photographed: ${error instanceof Error ? error.message : String(error)})`,
    );
    return answer(
      "The text passes the server's checks, but its pages could not be photographed this time. Nothing is saved. To save the text, call again without draft.",
      true,
    );
  }
}
