"use client";

import { FolderIcon } from "@phosphor-icons/react/dist/ssr/Folder";
import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { useLocale } from "@tuja/i18n/use-locale";
import { RouterLink } from "@tuja/next-links/router-link";
import { Disclosure } from "@tuja/ui/components/disclosure";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { MetaLine } from "@tuja/ui/components/meta-line";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { controlSize } from "@tuja/ui/tokens.stylex";
import { useState } from "react";
import { TeamText } from "#src/translation/team-text.tsx";
import {
  fileFolderSchema,
  type FileFolderView,
  type FileListItem,
  type FileTeam,
} from "../files/file-folder-schema.ts";
import type { AgentNames } from "../views/load-agent-names.ts";
import { displayDate } from "./display-date.ts";
import { filePagePath } from "./file-page-path.ts";
import { useAgentName } from "./use-agent-name.ts";
import { useAuthorName } from "./use-author-name.ts";

async function fetchFolder(
  team: FileTeam,
  path: string,
): Promise<FileFolderView | null> {
  const query = new URLSearchParams({ team, path });
  const response = await fetch(`/api/files/folder?${query}`, {
    cache: "no-store",
  }).catch(() => null);
  if (response === null || !response.ok) return null;
  const answer = fileFolderSchema.safeParse(
    await response.json().catch(() => null),
  );
  return answer.success ? answer.data : null;
}

function fileName(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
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
  return (
    <ListRow
      wrap
      linkComponent={RouterLink}
      href={getLocalePath(filePagePath(file.path), locale)}
      detail={
        file.reason === "" ? undefined : <TeamText>{file.reason}</TeamText>
      }
      extra={
        <MetaLine
          facts={[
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
      {fileName(file.path)}
    </ListRow>
  );
}

function FolderRow({
  team,
  folder,
  agentNames,
}: {
  team: FileTeam;
  folder: FileFolderView["folders"][number];
  agentNames: AgentNames;
}) {
  const locale = useLocale();
  const agentName = useAgentName(agentNames);
  const [contents, setContents] = useState(folder.contents);
  const [open, setOpen] = useState(contents !== undefined);
  const [load, setLoad] = useState<"idle" | "loading" | "failed">("idle");
  const ownFolder = t({ en: "{name}'s own folder", zh: "{name}自己的文件夹" });
  const loading = t({ en: "Loading…", zh: "正在载入…" });
  const loadFailed = t({
    en: "This folder did not load. Close it and open it again to retry.",
    zh: "这个文件夹没能载入。收起后再展开即可重试。",
  });

  const name = folder.owner === null ? "" : agentName(folder.owner);
  const ownerName =
    locale === "zh" && /[\x21-\x7e]$/.test(name) ? `${name} ` : name;

  return (
    <Disclosure
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next || contents !== undefined || load === "loading") return;
        setLoad("loading");
        void fetchFolder(team, folder.path).then((loaded) => {
          if (loaded !== null) setContents(loaded);
          setLoad(loaded === null ? "failed" : "idle");
        });
      }}
      icon={<FolderIcon weight="bold" />}
      indent
      summary={
        <span css={stack.text}>
          <Text as="span" look="label" weight="semibold" verbatim>
            {folder.label}
          </Text>
          {folder.owner === null ? null : (
            <Text as="span" look="caption" tone="muted">
              {ownFolder.replace("{name}", ownerName)}
            </Text>
          )}
        </span>
      }
      trailing={
        <Text as="span" look="label" numeric>
          {new Intl.NumberFormat(locale).format(folder.count)}
        </Text>
      }
    >
      <div css={styles.inside}>
        {contents !== undefined ? (
          <FileTree team={team} root={contents} agentNames={agentNames} />
        ) : (
          <Text look="bodySmall" tone="muted" measure="none">
            {load === "failed" ? loadFailed : loading}
          </Text>
        )}
      </div>
    </Disclosure>
  );
}

/**
 * One team's files in a folder, by folder: each folder opens to its own
 * folders and its files, which show by name and link to their pages. A folder
 * that the page loaded with it starts open; any other loads when the reader
 * opens it.
 */
export function FileTree({
  team,
  root,
  agentNames,
}: {
  team: FileTeam;
  root: FileFolderView;
  agentNames: AgentNames;
}) {
  return (
    <div css={stack.tight}>
      {root.folders.map((folder) => (
        <FolderRow
          key={folder.path}
          team={team}
          folder={folder}
          agentNames={agentNames}
        />
      ))}
      {root.files.length === 0 ? null : (
        <List form="plain">
          {root.files.map((file) => (
            <FileRow key={file.path} file={file} agentNames={agentNames} />
          ))}
        </List>
      )}
    </div>
  );
}

const styles = stylex.create({
  inside: {
    paddingBlockStart: controlSize._1,
  },
});
