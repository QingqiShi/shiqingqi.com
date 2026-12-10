import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import type { SupportedLocale } from "@tuja/i18n/types";
import { RouterLink } from "@tuja/next-links/router-link";
import { Badge } from "@tuja/ui/components/badge";
import { Callout } from "@tuja/ui/components/callout";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { PageHeader } from "@tuja/ui/components/page-header";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import type { Trip } from "#src/trips/types.ts";
import { restoredFrom } from "./restored-from.ts";
import { revisionLabels, type RevisionWords } from "./revision-labels.ts";
import { summarizeChange } from "./summarize-change.ts";
import type { TripRevision } from "./trip-history.ts";

/** The revisions of a trip, newest first, each with when, who and what changed from the revision before. */
export function RevisionList({
  tripId,
  trip,
  revisions,
  locale,
  now,
  changed,
}: {
  tripId: string;
  trip: Trip;
  revisions: TripRevision[];
  locale: SupportedLocale;
  now: Date;
  /** A restore found that the trip changed since the user read it. */
  changed: boolean;
}) {
  const words: RevisionWords = {
    now: t({ en: "Under a minute ago", zh: "刚刚" }),
    you: t({ en: "You", zh: "你" }),
    member: t({ en: "Another member", zh: "其他成员" }),
    made: t({ en: "Trip made", zh: "创建行程" }),
    oldest: t({ en: "Oldest revision kept", zh: "保留的最早版本" }),
    none: t({ en: "Same as the revision before", zh: "与上一个版本相同" }),
    restored: t({
      en: "Restored the revision of {date}",
      zh: "恢复了 {date} 的版本",
    }),
    trip: t({ en: "Trip details", zh: "行程信息" }),
    day: t({ en: "Day {n}", zh: "第 {n} 天" }),
    dayAdded: t({ en: "{day} added", zh: "新增{day}" }),
    dayRemoved: t({ en: "{day} removed", zh: "删除{day}" }),
    dayChanges: t({ en: "{day}: {counts}", zh: "{day}：{counts}" }),
    added: t({ en: "{n} added", zh: "新增 {n}" }),
    changed: t({ en: "{n} changed", zh: "修改 {n}" }),
    removed: t({ en: "{n} removed", zh: "删除 {n}" }),
    comma: t({ en: ", ", zh: "，" }),
    oneMoreDay: t({ en: "1 more day", zh: "另有 1 天" }),
    moreDays: t({ en: "{n} more days", zh: "另有 {n} 天" }),
  };
  const labels = revisionLabels(words, locale);
  const current = t({ en: "Current", zh: "当前" });

  const restores = restoredFrom(revisions);

  const changeOf = (
    revision: TripRevision,
    older: TripRevision | undefined,
  ) => {
    const from = restores.get(revision.number);
    if (from) return labels.restored(from, trip.timeZone, now);
    if (!older) return labels.first(revision);
    if (!revision.trip || !older.trip) return null;
    return labels.change(summarizeChange(older.trip, revision.trip));
  };

  return (
    <div css={stack.group}>
      <PageHeader
        title={t({ en: "History", zh: "历史版本" })}
        description={t({
          en: "Each saved revision of the trip, newest first. Times are in the trip’s time zone, {zone}.",
          zh: "行程每次保存的版本，最新的在前。时间按行程的时区（{zone}）显示。",
        }).replace("{zone}", trip.timeZone.replaceAll("_", " "))}
      />
      {changed ? (
        <Callout intent="warning" role="alert">
          {t({
            en: "The trip changed after you opened that revision, so nothing was restored. The list shows the revisions as they are now.",
            zh: "你打开那个版本后行程有了改动，所以没有恢复。下面是现在的各个版本。",
          })}
        </Callout>
      ) : null}
      <List aria-label={t({ en: "Revisions", zh: "版本" })}>
        {revisions.map((revision, index) => (
          <ListRow
            key={revision.number}
            href={getLocalePath(
              `/${tripId}/history/${String(revision.number)}`,
              locale,
            )}
            linkComponent={RouterLink}
            wrap
            value={labels.savedAt(revision.savedAt, trip.timeZone, now)}
            detail={[
              labels.author(revision.author),
              changeOf(revision, revisions.at(index + 1)),
            ]
              .filter((part) => part !== null)
              .join(" · ")}
            extra={
              index === 0 ? (
                <Badge size="sm" intent="info">
                  {current}
                </Badge>
              ) : undefined
            }
          >
            {labels.ago(revision.savedAt, now)}
          </ListRow>
        ))}
      </List>
    </div>
  );
}
