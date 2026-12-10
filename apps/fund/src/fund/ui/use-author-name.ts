import { t } from "@tuja/i18n";
import type { AgentNames } from "../views/load-agent-names.ts";
import type { FileVersionView } from "../views/load-versioned-file.ts";
import { useAgentName } from "./use-agent-name.ts";

/**
 * Who wrote a version of a file. A version has no author when the agents
 * worked on the shared folder at the same time and the program did not see
 * which of them made the change: the page then says so, and names the agents
 * it can be when the program knows them.
 */
export function useAuthorName(
  names: AgentNames,
): (version: Pick<FileVersionView, "author" | "authorAmong">) => string {
  const agentName = useAgentName(names);
  const or = t({ en: " or ", zh: "或" });
  const oneOf = t({
    en: "{names} (the program did not see which)",
    zh: "{names}（程序没看到是哪一位）",
  });
  const unknown = t({ en: "Author not known", zh: "作者不明" });
  return ({ author, authorAmong }) => {
    if (author !== null) return agentName(author);
    if (authorAmong.length === 0) return unknown;
    return oneOf.replace("{names}", authorAmong.map(agentName).join(or));
  };
}
