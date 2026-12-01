"use client";

import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { useLocale } from "@tuja/i18n/use-locale";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { MetaLine } from "@tuja/ui/components/meta-line";
import { TabViewLink } from "@tuja/ui/components/tab-view";
import { privateOwner } from "../files/check-file-path.ts";
import type { SeatNames } from "../views/load-seat-names.ts";
import type { FileVersionView } from "../views/load-versioned-file.ts";
import { displayDate } from "./display-date.ts";
import { filePagePath } from "./file-page-path.ts";
import { useAuthorName } from "./use-author-name.ts";

export interface FileListItem extends FileVersionView {
  path: string;
}

function FileRow({
  file,
  seatNames,
}: {
  file: FileListItem;
  seatNames: SeatNames;
}) {
  const locale = useLocale();
  const authorName = useAuthorName(seatNames);
  const ownFolder = t({
    en: "A member's own folder",
    zh: "某成员自己的文件夹",
  });
  return (
    <ListRow
      wrap
      href={getLocalePath(filePagePath(file.path), locale)}
      linkComponent={TabViewLink}
      detail={file.reason}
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
  seatNames,
}: {
  files: readonly FileListItem[];
  seatNames: SeatNames;
}) {
  return (
    <List>
      {files.map((file) => (
        <FileRow key={file.path} file={file} seatNames={seatNames} />
      ))}
    </List>
  );
}
