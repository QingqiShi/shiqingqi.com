import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { z } from "zod";
import type { ReportLanguage } from "#src/fund/trade-log/say-in.ts";
import { SITE_MAP, sitePage } from "#src/fund/ui/site-page.ts";
import { answer, type ToolAnswer } from "./answer.ts";
import {
  PageMissingError,
  photographPages,
  type PageAccess,
  type PagePictures,
} from "./photograph-pages.ts";
import type { ShownOn } from "./shown-on.ts";

export const LOOK_AT_PAGE_DESCRIPTION = `Opens a page of the investor's site and returns pictures of it, as the investor sees it on a phone, with the links on it that you can open. Look at any page at any time: what you wrote in an earlier session, or how a page reads as a whole. Parts that fold are open in the pictures where they hold only your texts. The pages:
${SITE_MAP}
The investor's account, notes, files and trades, and everything of the team that ran the fund before you, are closed to you.`;

export const LOOK_AT_PAGE_INPUT = z.strictObject({
  path: z
    .string()
    .describe("The page's path, as in the list or as a link gives it."),
});

/** What the pictures of the pages need. */
export interface SiteAccess {
  access: PageAccess;
  /** The language that the team writes in. The pages in the other language show a translation. */
  language: ReportLanguage;
  log: (line: string) => void;
}

const LAYOUT =
  "A picture shows up to four phone screens side by side: each goes on where the one to its left ends.";

function photograph(
  paths: readonly string[],
  { access, language }: SiteAccess,
): Promise<PagePictures[]> {
  return photographPages(
    access,
    paths.map((given) => {
      const page = sitePage(given);
      if (page === null) throw new Error(`${given} is not a page to open.`);
      return { ...page, path: getLocalePath(page.path, language) };
    }),
  );
}

function pageContent(
  path: string,
  { screens, pictures, cut }: PagePictures,
): ToolAnswer["content"] {
  return [
    {
      type: "text",
      text: `${path}: ${screens.toFixed(1)} phone screens long.${cut ? " The pictures show its first part." : ""}`,
    },
    ...pictures.map((data) => ({
      type: "image" as const,
      data,
      mimeType: "image/png",
    })),
  ];
}

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The links of a page that the portfolio manager can open, one line each. */
function linkLines(
  links: PagePictures["links"],
  language: ReportLanguage,
): string[] {
  const prefix = getLocalePath("/", language);
  const opened = new Map<string, string>();
  for (const { path, text } of links) {
    const page = sitePage(
      prefix !== "/" && (path === prefix || path.startsWith(`${prefix}/`))
        ? path.slice(prefix.length) || "/"
        : path,
    );
    if (page !== null && !opened.has(page.path)) opened.set(page.path, text);
  }
  return [...opened].map(([path, text]) => `${path}: ${text}`);
}

/** Answers `look_at_page`. A failure of the browser is an answer for the agent, because the agent can work without the pictures. */
export async function lookAtPage(
  given: string,
  site: SiteAccess,
): Promise<ToolAnswer> {
  const page = sitePage(given);
  if (page === null) {
    return answer(
      `${given} is not a page that you can open. The pages:\n${SITE_MAP}`,
      true,
    );
  }
  try {
    const [shown] = await photograph([page.path], site);
    const links = linkLines(shown.links, site.language);
    return {
      content: [
        { type: "text", text: LAYOUT },
        ...pageContent(page.path, shown),
        ...(links.length === 0
          ? []
          : [
              {
                type: "text" as const,
                text: `Links on it:\n${links.join("\n")}`,
              },
            ]),
      ],
    };
  } catch (error) {
    if (error instanceof PageMissingError) {
      return answer(`The site has no page at ${page.path}.`, true);
    }
    site.log(`   (${page.path} could not be opened: ${reasonOf(error)})`);
    return answer(
      `${page.path} could not be opened this time. You can try again later.`,
      true,
    );
  }
}

/** What a tool that saved a text adds to its answer: the pages that show the text. The text is saved whether or not the pictures succeed. */
export async function savedTextShown(
  { seen, also }: ShownOn,
  site: SiteAccess,
): Promise<ToolAnswer["content"]> {
  const elsewhere =
    also.length === 0
      ? []
      : [
          {
            type: "text" as const,
            text: `Your words also show on these pages:\n${also.join("\n")}`,
          },
        ];
  try {
    const photographed = await photograph(seen, site);
    return [
      {
        type: "text",
        text: `Saved. This is how the investor sees it on a phone. ${LAYOUT}`,
      },
      ...photographed.flatMap((shown, index) =>
        pageContent(seen[index], shown),
      ),
      ...elsewhere,
    ];
  } catch (error) {
    site.log(`   (${seen.join(", ")} not photographed: ${reasonOf(error)})`);
    return [
      {
        type: "text",
        text: `Saved, but the pages that show it could not be opened this time: ${seen.join(" and ")}.`,
      },
      ...elsewhere,
    ];
  }
}
