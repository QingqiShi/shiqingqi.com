"use client";

import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Button } from "@tuja/ui/components/button";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { Section } from "@tuja/ui/components/section";
import { Text } from "@tuja/ui/components/text";
import { TeamText } from "#src/translation/team-text.tsx";
import { PLANNED_START_WINDOW_MS } from "../team-start/planned-start-window-ms.ts";
import type { ShownPlannedStart } from "../team-start/types.ts";
import { sessionLabel } from "./session-label.ts";
import { useUserSave } from "./use-user-save.ts";

/** What became of a planned session whose time has come; null before that. */
function useStateText(planned: ShownPlannedStart): string | null {
  const locale = useLocale();
  const when = (at: Date) => sessionLabel({ openedAt: at }, locale);
  switch (planned.state) {
    case "planned":
      return null;
    case "due":
      return t({
        en: "Starts once your computer is awake and no other session runs. It lapses at {when}.",
        zh: "电脑醒着、也没有别的工作在进行时就会开工，过了 {when} 就作废。",
      }).replace(
        "{when}",
        when(new Date(planned.startAt.getTime() + PLANNED_START_WINDOW_MS)),
      );
    case "missed":
      return t({
        en: "Your computer could not start it within two hours, so it lapsed.",
        zh: "电脑两小时内没能开工，这次已经作废。",
      });
    case "claimed":
      return t({
        en: "The team is starting.",
        zh: "团队正在开工。",
      });
    case "stalled":
      return t({
        en: "Your computer started it at {when}, but no session has begun since. The log on your computer says why.",
        zh: "电脑在 {when} 启动了它，但之后没有开始工作。原因见电脑上的日志。",
      }).replace("{when}", when(planned.claimedAt));
  }
}

function PlannedSession({ planned }: { planned: ShownPlannedStart }) {
  const { save, saving, error } = useUserSave<"cancel">(() => undefined);
  const stateText = useStateText(planned);
  const when = sessionLabel({ openedAt: planned.startAt }, useLocale());
  return (
    <ListRow
      wrap
      detail={<TeamText>{planned.reason}</TeamText>}
      extra={stateText ?? undefined}
      below={
        error === null ? undefined : (
          <Text as="p" look="bodySmall" tone="destructive" measure="none">
            {error}
          </Text>
        )
      }
      actions={
        planned.state === "planned" || planned.state === "due" ? (
          <Button
            look="outline"
            size="sm"
            aria-label={t({
              en: "Cancel the session planned for {when}",
              zh: "取消 {when} 的开工",
            }).replace("{when}", when)}
            loading={saving !== null}
            disabled={saving !== null}
            onClick={() => {
              save("cancel", "/api/team-start/planned/cancel", {
                id: planned.id,
              });
            }}
          >
            {t({ en: "Cancel", zh: "取消" })}
          </Button>
        ) : undefined
      }
    >
      {when}
    </ListRow>
  );
}

/** The sessions that the manager planned besides the scheduled one, until a session answers them. The user can cancel each one that waits. */
export function PlannedSessions({
  sessions,
}: {
  sessions: readonly ShownPlannedStart[];
}) {
  if (sessions.length === 0) return null;
  return (
    <Section
      level={2}
      look="heading"
      title={t({ en: "Extra sessions", zh: "额外开工" })}
      description={t({
        en: "Planned by the manager. Your computer must be on and awake at the time.",
        zh: "经理自己安排的。到时候电脑要开着、没有睡着。",
      })}
    >
      <List form="plain">
        {sessions.map((planned) => (
          <PlannedSession key={planned.id} planned={planned} />
        ))}
      </List>
    </Section>
  );
}
