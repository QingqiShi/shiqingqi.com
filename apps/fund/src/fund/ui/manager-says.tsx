"use client";

import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { sessionDate } from "../team-sessions/session-date.ts";
import { displayDate } from "./display-date.ts";
import {
  LatestSessionText,
  type LatestSession,
} from "./latest-session-text.tsx";
import { sessionPagePath } from "./session-page-path.ts";
import { SpeechBubble } from "./speech-bubble.tsx";
import { useOrdersText } from "./use-orders-text.ts";

/** What the manager says about its latest session, which a press opens. */
export function ManagerSays({
  session,
  orders,
}: {
  session: LatestSession;
  /** How many orders the session placed; null when the page did not read it. */
  orders: number | null;
}) {
  const day = displayDate(sessionDate(session), useLocale(), "weekday");
  const ordersText = useOrdersText();
  const noOrders = t({ en: "no orders", zh: "没有下单" });
  const dayAndOrders = t({ en: "{day}, {orders}", zh: "{day}，{orders}" });
  return (
    <SpeechBubble
      path={sessionPagePath(session.id)}
      note={
        orders === null
          ? day
          : dayAndOrders
              .replace("{day}", day)
              .replace("{orders}", orders === 0 ? noOrders : ordersText(orders))
      }
    >
      <LatestSessionText session={session} lines={6} />
    </SpeechBubble>
  );
}
