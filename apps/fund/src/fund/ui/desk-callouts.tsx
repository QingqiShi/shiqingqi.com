import { t } from "@tuja/i18n";
import type { SupportedLocale } from "@tuja/i18n/types";
import { Callout } from "@tuja/ui/components/callout";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import type { AgentNames } from "../views/load-agent-names.ts";
import type { DeskView } from "../views/load-desk.ts";
import type { LatestTeamSession } from "../views/load-latest-team-session.ts";
import { InterruptedCallout } from "./interrupted-callout.tsx";
import { MarkdownText } from "./markdown-text.tsx";
import { sessionLabel } from "./session-label.ts";

function StartFailureCallout({
  failure,
  locale,
}: {
  failure: NonNullable<DeskView["startFailure"]>;
  locale: SupportedLocale;
}) {
  return (
    <Callout
      intent="warning"
      title={t({
        en: "The team started at {when} and did not get to work",
        zh: "团队在 {when} 启动了，但没有开成工",
      }).replace(
        "{when}",
        sessionLabel({ openedAt: failure.reportedAt }, locale),
      )}
    >
      <div css={stack.item}>
        <Text as="p" look="bodySmall" measure="none" verbatim>
          {t({ en: "Reason: {reason}", zh: "原因：{reason}" }).replace(
            "{reason}",
            () => failure.reason,
          )}
        </Text>
        <Text as="p" look="bodySmall" measure="none">
          {t({
            en: "This notice stays until a session begins or resumes.",
            zh: "等到有一次工作开始或接着进行，这条提示才会消失。",
          })}
        </Text>
      </div>
    </Callout>
  );
}

/** Escapes Markdown punctuation so that an agent's name shows as written. The PM named the analysts it hired before the team became one portfolio manager, so a name can contain such punctuation. */
function markdownLiteral(text: string): string {
  return text.replaceAll(/[!-/:-@[-`{-~]/g, "\\$&");
}

function UnsolvedAgents({
  teamSession,
  agentNames,
  locale,
}: {
  teamSession: LatestTeamSession;
  agentNames: AgentNames;
  locale: SupportedLocale;
}) {
  if (teamSession.unsolvedBesidesNote.length === 0) return null;
  const unavailableLine = t({
    en: "{name} could not work in it: {reason}",
    zh: "{name} 这次没能工作：{reason}",
  });
  return (
    <Callout
      intent="warning"
      title={t({
        en: "Not all of the team could work in the session that began {when}",
        zh: "{when} 开始的工作里有 agent 没能工作",
      }).replace("{when}", sessionLabel(teamSession, locale))}
    >
      <div css={stack.item}>
        {teamSession.unsolvedBesidesNote.map(({ agentId, reason }, index) => (
          <MarkdownText key={`${agentId}:${String(index)}`}>
            {unavailableLine
              .replace("{name}", () =>
                markdownLiteral(agentNames[agentId] ?? agentId),
              )
              .replace("{reason}", () => reason)}
          </MarkdownText>
        ))}
      </div>
    </Callout>
  );
}

type Attention = Pick<DeskView, "startFailure" | "latestTeamSession">;

/** What went wrong with the team's latest work, and needs the user's attention. */
export function DeskCallouts({
  desk: { startFailure, latestTeamSession, agentNames },
  locale,
}: {
  desk: Attention & Pick<DeskView, "agentNames">;
  locale: SupportedLocale;
}) {
  return (
    <>
      {startFailure === null ? null : (
        <StartFailureCallout failure={startFailure} locale={locale} />
      )}
      {latestTeamSession === null ? null : (
        <>
          {latestTeamSession.status === "interrupted" ? (
            <InterruptedCallout
              title={t({
                en: "The session that began {when} was interrupted",
                zh: "{when} 开始的工作中断了",
              }).replace("{when}", sessionLabel(latestTeamSession, locale))}
              session={latestTeamSession}
              note={latestTeamSession.interruptNote}
            />
          ) : null}
          <UnsolvedAgents
            teamSession={latestTeamSession}
            agentNames={agentNames}
            locale={locale}
          />
        </>
      )}
    </>
  );
}
