"use client";

import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { MetaLine } from "@tuja/ui/components/meta-line";
import { TabViewLink } from "@tuja/ui/components/tab-view";
import { useTeamText } from "#src/translation/use-team-texts.ts";
import type { AgentNames } from "../views/load-agent-names.ts";
import type { FileVersionView } from "../views/load-versioned-file.ts";
import { displayDate } from "./display-date.ts";
import { useAuthorName } from "./use-author-name.ts";

/** A link to the page of a team file, named by its newest version, with why it was written, who wrote it and when. */
export function FileLinkRow({
  version,
  href,
  agentNames,
}: {
  version: FileVersionView;
  href: string;
  agentNames: AgentNames;
}) {
  const locale = useLocale();
  const authorName = useAuthorName(agentNames);
  const reason = useTeamText(version.reason).text;
  return (
    <List>
      <ListRow
        wrap
        href={href}
        linkComponent={TabViewLink}
        detail={reason === "" ? undefined : reason}
        extra={
          <MetaLine
            facts={[
              authorName(version),
              displayDate(version.writtenOn, locale, "dayYear"),
            ]}
          />
        }
      >
        {t({ en: "Version {n}", zh: "第 {n} 版" }).replace(
          "{n}",
          String(version.version),
        )}
      </ListRow>
    </List>
  );
}
