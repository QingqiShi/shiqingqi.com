"use client";

import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { useLocale } from "@tuja/i18n/use-locale";
import { Badge } from "@tuja/ui/components/badge";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { MetaLine } from "@tuja/ui/components/meta-line";
import { TabViewLink } from "@tuja/ui/components/tab-view";
import { useTeamText } from "#src/translation/use-team-texts.ts";
import { privateOwner } from "../files/check-file-path.ts";
import type { AgentNames } from "../views/load-agent-names.ts";
import type { FileVersionView } from "../views/load-versioned-file.ts";
import { displayDate } from "./display-date.ts";
import { filePagePath } from "./file-page-path.ts";
import { useAuthorName } from "./use-author-name.ts";

export interface FileListItem extends FileVersionView {
  path: string;
}

function FileRow({
  file,
  agentNames,
}: {
  file: FileListItem;
  agentNames: AgentNames;
}) {
  const locale = useLocale();
  const authorName = useAuthorName(agentNames);
  const reason = useTeamText(file.reason).text;
  const ownFolder = t({
    en: "An agent's own folder",
    zh: "某个 agent 自己的文件夹",
  });
  return (
    <ListRow
      wrap
      href={getLocalePath(filePagePath(file.path), locale)}
      linkComponent={TabViewLink}
      detail={reason}
      trailing={
        file.archived ? (
          <Badge size="sm" intent="neutral">
            {t({ en: "Former team", zh: "前一个团队" })}
          </Badge>
        ) : undefined
      }
      extra={
        <MetaLine
          facts={[
            ...(privateOwner(file.path) === undefined ? [] : [ownFolder]),
            t({ en: "Version {n}", zh: "第 {n} 版" }).replace(
              "{n}",
              String(file.version),
            ),
            authorName(file),
            displayDate(file.writtenOn, locale, "dayYear"),
          ]}
        />
      }
    >
      {file.path}
    </ListRow>
  );
}

/** The team's files by path, each with its latest change. */
export function FileList({
  files,
  agentNames,
}: {
  files: readonly FileListItem[];
  agentNames: AgentNames;
}) {
  return (
    <List>
      {files.map((file) => (
        <FileRow key={file.path} file={file} agentNames={agentNames} />
      ))}
    </List>
  );
}
