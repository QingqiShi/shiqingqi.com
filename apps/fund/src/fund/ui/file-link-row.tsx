"use client";

import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { List } from "@tuja/ui/components/list";
import { MetaLine } from "@tuja/ui/components/meta-line";
import { TeamText } from "#src/translation/team-text.tsx";
import type { AgentNames } from "../views/load-agent-names.ts";
import type { FileVersionView } from "../views/load-versioned-file.ts";
import { displayDate } from "./display-date.ts";
import { LinkRow } from "./link-row.tsx";
import { useAuthorName } from "./use-author-name.ts";

/** A link to the page of a team file, named by its newest version, with why it was written, who wrote it and when. */
export function FileLinkRow({
  version,
  path,
  agentNames,
}: {
  version: FileVersionView;
  path: string;
  agentNames: AgentNames;
}) {
  const locale = useLocale();
  const authorName = useAuthorName(agentNames);
  return (
    <List form="plain">
      <LinkRow
        path={path}
        detail={
          version.reason === "" ? undefined : (
            <TeamText>{version.reason}</TeamText>
          )
        }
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
      </LinkRow>
    </List>
  );
}
