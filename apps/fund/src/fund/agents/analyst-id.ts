/** The form of every agent id: it becomes a folder name and enters the sandbox's rules. */
export const AGENT_ID = /^[a-z][a-z0-9-]*$/;

/** Ids that no hire can take: the fixed agents, and the names the server writes as a speaker or an author. */
export const RESERVED_AGENT_IDS: ReadonlySet<string> = new Set([
  "pm",
  "risk",
  "server",
  "owner",
]);

const PREFIX = "analyst-";
const MAX_SLUG = 32;

/** A long slug ends at a whole word where it has one in reach. */
function shorten(text: string): string {
  if (text.length <= MAX_SLUG) return text;
  const wordEnd = text.slice(0, MAX_SLUG + 1).lastIndexOf("-");
  return text
    .slice(0, wordEnd > 0 ? wordEnd : MAX_SLUG)
    .replace(/(-(and|or|of|for|the|in|to))+$/, "");
}

function slug(name: string): string {
  return shorten(
    name
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/['’]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      // The id already starts with `analyst-`.
      .replace(/(^|-)analyst(?=-|$)/g, "")
      .replace(/^-+|-+$/g, ""),
  );
}

/**
 * The id of a new analyst, made from the name the portfolio manager gave:
 * `analyst-` and the name in lowercase ASCII letters, digits and dashes,
 * with `-2`, `-3`… when that id was ever taken, or `analyst-<n>` when the
 * name gives nothing usable. `taken` holds every agent id the fund has had,
 * dismissed analysts included, so an id is never used twice.
 */
export function analystId(name: string, taken: ReadonlySet<string>): string {
  const free = (id: string) =>
    !taken.has(id) && !RESERVED_AGENT_IDS.has(id) && AGENT_ID.test(id);
  const base = slug(name);
  if (base !== "") {
    const id = `${PREFIX}${base}`;
    if (free(id)) return id;
    for (let n = 2; ; n += 1) {
      if (free(`${id}-${String(n)}`)) return `${id}-${String(n)}`;
    }
  }
  for (let n = 1; ; n += 1) {
    if (free(`${PREFIX}${String(n)}`)) return `${PREFIX}${String(n)}`;
  }
}
