"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { useLocale } from "@tuja/i18n/use-locale";
import { RouterLink } from "@tuja/next-links/router-link";
import { color } from "@tuja/ui/color.stylex";
import { cardSurface } from "@tuja/ui/components/card.stylex";
import { FlowBlock } from "@tuja/ui/components/flow-block";
import { Text } from "@tuja/ui/components/text";
import { useFlowBlock } from "@tuja/ui/hooks/use-flow-block";
import { buttonReset } from "@tuja/ui/primitives/reset.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { space } from "@tuja/ui/tokens.stylex";
import { TeamTextSwap } from "#src/translation/team-text.tsx";
import { useTeamText } from "#src/translation/use-team-texts.ts";
import { formatPrice } from "../orders/format-price.ts";
import { plainText } from "./plain-text.ts";
import { sessionPagePath } from "./session-page-path.ts";
import { stockPagePath } from "./stock-page-path.ts";
import { useOrderWords } from "./use-order-words.ts";
import { viewPagePath } from "./view-page-path.ts";
import type { Decision } from "./work-items.ts";

const styles = stylex.create({
  card: {
    inlineSize: "100%",
    boxSizing: "border-box",
    textAlign: "start",
    textDecoration: "none",
    color: color.cardForeground,
    paddingBlock: space._2,
    paddingInline: space._3,
  },
});

/** The page that shows what was decided; null for the summary, which opens in place. */
function pathOf(decision: Decision, teamSessionId: string): string | null {
  switch (decision.kind) {
    case "case":
      return stockPagePath(decision.symbol);
    case "view":
      return viewPagePath(decision.name);
    case "questionOpened":
    case "questionClosed":
      return "/research/questions";
    case "cash":
      return "/research/cash";
    case "screen":
      return "/research/screen";
    case "order":
    case "cancel":
      return sessionPagePath(teamSessionId);
    case "summary":
      return null;
  }
}

/** A judgement or an order in the chat of a session, which opens the page that shows it. */
export function DecisionCard({
  decision,
  time,
  teamSessionId,
  onOpen,
}: {
  decision: Decision;
  time: string;
  teamSessionId: string;
  /** Called when the reader taps one that no page shows yet, with the element tapped. */
  onOpen: (from: HTMLElement) => void;
}) {
  const locale = useLocale();
  const orderWords = useOrderWords();
  const caseTitles = {
    own: t({ en: "Wrote why to own {symbol}", zh: "写了买入理由：{symbol}" }),
    watch: t({
      en: "Wrote why to watch {symbol}",
      zh: "写了关注理由：{symbol}",
    }),
    pass: t({
      en: "Wrote why to pass on {symbol}",
      zh: "写了放弃理由：{symbol}",
    }),
  };
  const viewTitle = t({
    en: "Wrote a view: {title}",
    zh: "写了大判断：{title}",
  });
  const droppedTitle = t({
    en: "Dropped a view: {title}",
    zh: "放弃了大判断：{title}",
  });
  const orderTitle = t({
    en: "Placed an order: {order} at {price}",
    zh: "下单：{order}，限价 {price}",
  });
  const plainTitles = {
    questionOpened: t({ en: "Opened a question", zh: "提出待查问题" }),
    questionClosed: t({ en: "Closed a question", zh: "结束待查问题" }),
    cash: t({ en: "Wrote why the fund keeps cash", zh: "写了留现金的理由" }),
    screen: t({
      en: "Set the screen's conditions",
      zh: "设定了筛选条件",
    }),
    summary: t({ en: "Wrote the summary", zh: "写了小结" }),
    cancel: t({ en: "Cancelled an order", zh: "撤了一笔订单" }),
  };
  const viewName = useTeamText(decision.kind === "view" ? decision.title : "");
  const text = useTeamText("text" in decision ? decision.text : "");
  const title =
    decision.kind === "case"
      ? caseTitles[decision.decision].replace("{symbol}", decision.symbol)
      : decision.kind === "view"
        ? (decision.dropped ? droppedTitle : viewTitle).replace(
            "{title}",
            viewName.text,
          )
        : decision.kind === "order"
          ? orderTitle
              .replace("{order}", orderWords(decision))
              .replace("{price}", formatPrice(decision.limitPrice))
          : plainTitles[decision.kind];
  const words = (
    <>
      <Text as="span" look="caption" tone="muted">
        {time}
      </Text>
      <Text as="span" look="bodySmall" weight="semibold" measure="none">
        <TeamTextSwap text={title} translating={viewName.translating} />
      </Text>
      {text.text === "" ? null : (
        <FlowBlock as="span">
          <Text as="span" look="bodySmall" tone="muted" measure="none">
            <TeamTextSwap
              text={plainText(text.text)}
              translating={text.translating}
              lines={3}
            />
          </Text>
        </FlowBlock>
      )}
    </>
  );
  const path = pathOf(decision, teamSessionId);
  const { ref, skin } = useFlowBlock({ surface: true });
  return path === null ? (
    <button
      type="button"
      ref={ref}
      css={[
        buttonReset.base,
        cardSurface.base,
        cardSurface.interactive,
        stack.text,
        styles.card,
      ]}
      onClick={({ currentTarget }) => {
        onOpen(currentTarget);
      }}
    >
      {words}
      {skin}
    </button>
  ) : (
    <RouterLink
      ref={ref}
      href={getLocalePath(path, locale)}
      {...stylex.props(
        cardSurface.base,
        cardSurface.interactive,
        stack.text,
        styles.card,
      )}
    >
      {words}
      {skin}
    </RouterLink>
  );
}
