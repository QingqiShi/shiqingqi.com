import { t } from "@tuja/i18n";
import type { AgentNames } from "../views/load-agent-names.ts";
import type { FileVersionView } from "../views/load-versioned-file.ts";
import { useAgentName } from "./use-agent-name.ts";

/**
 * Who wrote a version of a file. A version has no author when agents worked
 * on the shared folder at the same time and the runner process did not see
 * which of them made the change. The page then says so, and lists the agents
 * who may have made it, if the runner process reported them.
 */
export function useAuthorName(
  names: AgentNames,
): (version: Pick<FileVersionView, "author" | "authorAmong">) => string {
  const agentName = useAgentName(names);
  const or = t({ en: " or ", zh: "或" });
  const oneOf = t({
    en: "{names} (the system did not see which)",
    zh: "{names}（系统没看到是哪一位）",
  });
  const unknown = t({ en: "Author not known", zh: "作者不明" });
  return ({ author, authorAmong }) => {
    if (author !== null) return agentName(author);
    if (authorAmong.length === 0) return unknown;
    return oneOf.replace("{names}", authorAmong.map(agentName).join(or));
  };
}
