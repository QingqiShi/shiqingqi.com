"use client";

import { toApiError } from "@tuja/auth-ui/api-error";
import { postJson } from "@tuja/auth-ui/fetch-json";
import { t } from "@tuja/i18n";
import { Button } from "@tuja/ui/components/button";
import { Callout } from "@tuja/ui/components/callout";
import { FormFooter } from "@tuja/ui/components/form-footer";
import { Sheet } from "@tuja/ui/components/sheet";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { privateOwner } from "../files/check-file-path.ts";

/**
 * The owner's way to set a file of the team back to the version on screen:
 * a button, and a sheet that says what follows before it does it.
 */
export function RestoreVersion({
  path,
  version,
  href,
}: {
  path: string;
  version: number;
  /** The page of the file, which shows the new version afterwards. */
  href: string;
}) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const close = () => {
    setIsOpen(false);
  };
  return (
    <>
      <Button
        look="outline"
        size="sm"
        onClick={() => {
          setError(null);
          setIsOpen(true);
        }}
      >
        {t({ en: "Restore this version", zh: "恢复这一版" })}
      </Button>
      <Sheet
        isOpen={isOpen}
        onClose={close}
        closeLabel={t({ en: "Close", zh: "关闭" })}
        title={t({
          en: "Set the file back to version {n}?",
          zh: "把文件恢复成第 {n} 版？",
        }).replace("{n}", String(version))}
      >
        <form
          css={stack.group}
          onSubmit={(event) => {
            event.preventDefault();
            setSaving(true);
            setError(null);
            postJson("/api/files/restore", { path, version })
              .then(() => {
                close();
                setSaving(false);
                router.push(href);
                router.refresh();
              })
              .catch((cause: unknown) => {
                setError(toApiError(cause).code);
                setSaving(false);
              });
          }}
        >
          <Text as="p" look="bodySmall" tone="muted">
            {t({
              en: "This adds a new version with the same content as version {n}, with you as its author. Every version that the team wrote stays in the history. The team works from your version from its next start.",
              zh: "这会新增一个版本，内容和第 {n} 版相同，作者是你。团队写过的版本都留在修改记录里。团队从下一次开工起用你这一版。",
            }).replace("{n}", String(version))}
            {privateOwner(path) === undefined
              ? t({
                  en: " At that start the portfolio manager is told that the file was set back, and so is the member who wrote the version that yours replaces.",
                  zh: "那次开工时，基金经理会被告知这个文件被改回了旧版本，写了被替换那一版的成员也会。",
                })
              : t({
                  en: " At that start the member whose folder it is is told that the file was set back.",
                  zh: "那次开工时，这位成员会被告知这个文件被改回了旧版本。",
                })}
            {t({
              en: " If the team is at work right now, what it changes in this file today also stays in the history, below your version.",
              zh: "如果团队此刻正在开工，它今天对这个文件的改动也会留在修改记录里，排在你这一版下面。",
            })}
          </Text>
          {error === null ? null : (
            <Callout intent="destructive">
              {error === "same_content"
                ? t({
                    en: "The file already has the content of version {n}.",
                    zh: "文件现在的内容已经和第 {n} 版相同。",
                  }).replace("{n}", String(version))
                : error === "version_deleted"
                  ? t({
                      en: "Version {n} is the one that deleted the file, so it has no content to put back.",
                      zh: "第 {n} 版是删除文件的那一版，没有内容可以恢复。",
                    }).replace("{n}", String(version))
                  : t({
                      en: "The file was not set back. Try again.",
                      zh: "没有恢复成功，请再试一次。",
                    })}
            </Callout>
          )}
          <FormFooter>
            <Button look="ghost" type="button" onClick={close}>
              {t({ en: "Cancel", zh: "取消" })}
            </Button>
            <Button look="primary" type="submit" loading={saving}>
              {t({ en: "Restore", zh: "恢复" })}
            </Button>
          </FormFooter>
        </form>
      </Sheet>
    </>
  );
}
