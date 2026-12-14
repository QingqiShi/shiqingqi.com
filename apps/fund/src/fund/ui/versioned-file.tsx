"use client";

import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Badge } from "@tuja/ui/components/badge";
import { Button } from "@tuja/ui/components/button";
import { Callout } from "@tuja/ui/components/callout";
import { Card } from "@tuja/ui/components/card";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { MetaLine } from "@tuja/ui/components/meta-line";
import { Section } from "@tuja/ui/components/section";
import { TabViewLink } from "@tuja/ui/components/tab-view";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { TeamMarkdown } from "#src/translation/team-markdown.tsx";
import { useTeamText } from "#src/translation/use-team-texts.ts";
import type { AgentNames } from "../views/load-agent-names.ts";
import type {
  FileVersionView,
  VersionedFileView,
} from "../views/load-versioned-file.ts";
import { displayDate } from "./display-date.ts";
import { MarkdownText } from "./markdown-text.tsx";
import { RestoreVersion } from "./restore-version.tsx";
import { useAuthorName } from "./use-author-name.ts";

const MARKDOWN_PATH = /(\.md|\.markdown|\.txt|\/[^./]+|^[^./]+)$/i;

/**
 * The content as markdown. A file whose name shows it is not markdown, such
 * as `.py` or `.json`, becomes a block of code, so that markdown rendering
 * does not alter it.
 */
function asMarkdown(path: string, content: string): string {
  if (MARKDOWN_PATH.test(path)) return content;
  const longestRun = Math.max(
    0,
    ...(content.match(/`+/g) ?? []).map((run) => run.length),
  );
  const fence = "`".repeat(Math.max(3, longestRun + 1));
  return `${fence}text\n${content}\n${fence}`;
}

/**
 * Whether an agent wrote the content of the version. A version that the user
 * set back has the content of the version it restored, so the author of that
 * one counts.
 */
function teamWroteContent(
  file: VersionedFileView,
  version: FileVersionView,
): boolean {
  if (version.author !== "owner") return true;
  const restored = file.versions.find(
    (candidate) => candidate.version === version.restoredFrom,
  );
  return (
    restored !== undefined &&
    restored.version < version.version &&
    teamWroteContent(file, restored)
  );
}

function VersionRow({
  version,
  href,
  current,
  agentNames,
}: {
  version: FileVersionView;
  href: string;
  current: boolean;
  agentNames: AgentNames;
}) {
  const locale = useLocale();
  const authorName = useAuthorName(agentNames);
  const reason = useTeamText(version.reason).text;
  return (
    <ListRow
      wrap
      href={href}
      linkComponent={TabViewLink}
      aria-current={current ? "page" : undefined}
      detail={
        version.restoredFrom === null
          ? reason
          : t({
              en: "Set back to version {n}",
              zh: "恢复成第 {n} 版",
            }).replace("{n}", String(version.restoredFrom))
      }
      trailing={
        version.deleted ? (
          <Badge size="sm" intent="neutral">
            {t({ en: "Deleted", zh: "删除" })}
          </Badge>
        ) : version.archived ? (
          <Badge size="sm" intent="neutral">
            {t({ en: "Former team", zh: "前一个团队" })}
          </Badge>
        ) : undefined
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
    </ListRow>
  );
}

/**
 * A file of the team: the rendered version on screen, who wrote it and when,
 * and the list of every version, each with its reason when it has one. Each
 * version opens at `{href}?version={n}`. On an older version, or on the last
 * content of a deleted file, the user can set the file back to it.
 */
export function VersionedFile({
  file,
  href,
  agentNames,
}: {
  file: VersionedFileView;
  /** The page of the file, without a query. */
  href: string;
  agentNames: AgentNames;
}) {
  const locale = useLocale();
  const authorName = useAuthorName(agentNames);
  const { shown } = file;
  const isLatest =
    shown.version >= file.latestVersion - (file.deletedNow ? 1 : 0);
  return (
    <div css={stack.group}>
      {file.deletedNow ? (
        <Callout intent="warning">
          {t({
            en: "The team deleted this file in version {n}. Its last content is below.",
            zh: "团队在第 {n} 版删除了这个文件。下面是它最后的内容。",
          }).replace("{n}", String(file.latestVersion))}
        </Callout>
      ) : null}
      {isLatest ? null : (
        <Callout
          intent="info"
          action={
            <Button href={href} look="outline" size="sm">
              {t({ en: "Show the latest", zh: "看最新版" })}
            </Button>
          }
        >
          {t({
            en: "You are reading version {n} of {latest}. It is an older version.",
            zh: "你在看第 {n} 版（共 {latest} 版），这是旧版本。",
          })
            .replace("{n}", String(shown.version))
            .replace("{latest}", String(file.latestVersion))}
        </Callout>
      )}
      <Card>
        <div css={stack.item}>
          <Text as="p" look="caption" tone="muted">
            <MetaLine
              facts={[
                t({ en: "Version {n}", zh: "第 {n} 版" }).replace(
                  "{n}",
                  String(shown.version),
                ),
                authorName(shown),
                displayDate(shown.writtenOn, locale, "dayYear"),
                ...(shown.archived
                  ? [t({ en: "Former team", zh: "前一个团队" })]
                  : []),
              ]}
            />
          </Text>
          {MARKDOWN_PATH.test(file.path) && teamWroteContent(file, shown) ? (
            <TeamMarkdown>{shown.content}</TeamMarkdown>
          ) : (
            <MarkdownText>{asMarkdown(file.path, shown.content)}</MarkdownText>
          )}
        </div>
      </Card>
      {isLatest && !file.deletedNow ? null : (
        <div>
          <RestoreVersion
            path={file.path}
            version={shown.version}
            href={href}
          />
        </div>
      )}
      <Section
        level={3}
        title={t({ en: "Versions", zh: "修改记录" })}
        description={t({
          en: "Every change is kept, with who made it and when.",
          zh: "每次修改都会保留，并注明是谁、在什么时候改的。",
        })}
      >
        <List>
          {file.versions.map((version) => (
            <VersionRow
              key={version.version}
              version={version}
              href={`${href}?version=${String(version.version)}`}
              current={version.version === shown.version}
              agentNames={agentNames}
            />
          ))}
        </List>
      </Section>
    </div>
  );
}

/** A link to the page of a file: its latest version, why it was written, and who wrote it and when. */
export function VersionedFileLink({
  file,
  href,
  agentNames,
}: {
  file: VersionedFileView;
  href: string;
  agentNames: AgentNames;
}) {
  const locale = useLocale();
  const authorName = useAuthorName(agentNames);
  const reason = useTeamText(file.shown.reason).text;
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
              authorName(file.shown),
              displayDate(file.shown.writtenOn, locale, "dayYear"),
            ]}
          />
        }
      >
        {t({ en: "Version {n}", zh: "第 {n} 版" }).replace(
          "{n}",
          String(file.shown.version),
        )}
      </ListRow>
    </List>
  );
}
