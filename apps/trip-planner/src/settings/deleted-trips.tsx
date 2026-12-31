"use client";

import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react/dist/ssr/ArrowCounterClockwise";
import { t } from "@tuja/i18n";
import { Button } from "@tuja/ui/components/button";
import { Callout } from "@tuja/ui/components/callout";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { useState } from "react";
import { useTripApi } from "#src/trips/trip-api.ts";
import { SettingsSection } from "./settings-section.tsx";

export interface DeletedTripRow {
  id: string;
  title: string;
  detail: string;
}

/** The trips that the user deleted, each with a button that opens it again for everyone on it. */
export function DeletedTrips({ trips }: { trips: DeletedTripRow[] }) {
  const api = useTripApi();
  const [restoring, setRestoring] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  const restore = async (id: string) => {
    setRestoring(id);
    setFailed(false);
    try {
      await api.undelete(id);
    } catch {
      setFailed(true);
    }
    setRestoring(null);
  };

  const restoreLabel = t({ en: "Restore", zh: "恢复" });
  const restoreTitle = t({ en: "Restore {title}", zh: "恢复 {title}" });

  return (
    <SettingsSection
      level={2}
      title={t({ en: "Deleted trips", zh: "已删除的行程" })}
      description={t({
        en: "Nobody can open these until you restore them. Then everyone who was on the trip gets it back, with its history. Old invite links stay ended.",
        zh: "恢复之前，谁都打不开它们。恢复后，原来的成员都能重新看到行程和历史记录。旧的邀请链接不会恢复。",
      })}
    >
      <List aria-label={t({ en: "Deleted trips", zh: "已删除的行程" })}>
        {trips.map(({ id, title, detail }) => (
          <ListRow
            key={id}
            wrap
            detail={detail}
            actions={
              <Button
                size="sm"
                look="ghost"
                icon={<ArrowCounterClockwiseIcon weight="bold" />}
                aria-label={restoreTitle.replace("{title}", () => title)}
                loading={restoring === id}
                disabled={restoring !== null && restoring !== id}
                onClick={() => {
                  void restore(id);
                }}
              >
                {restoreLabel}
              </Button>
            }
          >
            {title}
          </ListRow>
        ))}
      </List>
      {failed ? (
        <Callout intent="destructive" role="alert">
          {t({
            en: "The trip was not restored. Try again.",
            zh: "行程没有恢复，请重试。",
          })}
        </Callout>
      ) : null}
    </SettingsSection>
  );
}
