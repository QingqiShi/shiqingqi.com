/** The pattern of every agent id. The id becomes a folder name and appears in the sandbox's rules. */
export const AGENT_ID = /^[a-z][a-z0-9-]*$/;

/** Ids that no hire can take: the ids of the fixed agents, and the names the server writes as a speaker or an author. */
export const RESERVED_AGENT_IDS: ReadonlySet<string> = new Set([
  "pm",
  "risk",
  "server",
  "owner",
]);

const PREFIX = "analyst-";
const MAX_SLUG = 32;

/** Shortens a slug longer than `MAX_SLUG` to at most that many characters, cutting at a dash when there is one, and drops the filler words that the cut leaves at the end. */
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
 * Makes the id of a new analyst from the name the portfolio manager gave:
 * `analyst-` followed by the name in lowercase ASCII letters, digits and
 * dashes. When that id was ever taken, it adds `-2`, `-3` and so on. When
 * the name has no usable characters, the id is `analyst-<n>`. `taken` holds
 * every agent id the fund has ever had, dismissed analysts included, so an
 * id is never used twice.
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
