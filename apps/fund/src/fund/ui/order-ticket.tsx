"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { color } from "@tuja/ui/color.stylex";
import { Card } from "@tuja/ui/components/card";
import { Disclosure } from "@tuja/ui/components/disclosure";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { typeModifier, typeRole } from "@tuja/ui/primitives/type.stylex";
import { rhythm } from "@tuja/ui/tokens.stylex";
import type { TicketView } from "../views/load-desk.ts";
import type { SeatNames } from "../views/load-seat-names.ts";
import { displayDate } from "./display-date.ts";
import { formatMoney } from "./format-money.ts";
import { MarkdownText } from "./markdown-text.tsx";
import { NoFillNote } from "./no-fill-note.tsx";
import { OutcomeButtons } from "./outcome-buttons.tsx";
import { SideBadge } from "./side-badge.tsx";
import { useSeatName } from "./use-seat-name.ts";

const styles = stylex.create({
  terms: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 7.5rem), 1fr))",
    gap: rhythm.item,
    margin: 0,
  },
  term: {
    margin: 0,
    color: color.mutedForeground,
  },
  value: {
    margin: 0,
  },
  headline: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: rhythm.tight,
  },
});

function Term({ label, value }: { label: string; value: string }) {
  return (
    <div css={stack.text}>
      <dt css={[typeRole.caption, styles.term]}>{label}</dt>
      <dd css={[typeRole.body, typeModifier.numeric, styles.value]}>{value}</dd>
    </div>
  );
}

/**
 * One order for the owner to place with the broker: side, shares, symbol,
 * limit and last day, who signed it, what happens if it does not fill, and
 * why, one tap away.
 */
export function OrderTicket({
  ticket,
  seatNames,
}: {
  ticket: TicketView;
  seatNames: SeatNames;
}) {
  const locale = useLocale();
  const seatName = useSeatName(seatNames);
  return (
    <Card>
      <div css={stack.item}>
        <div css={styles.headline}>
          <div css={stack.text}>
            <Text as="p" look="body" weight="semibold" numeric>
              {`${ticket.quantity.toLocaleString("en-GB")} × ${ticket.symbol}`}
            </Text>
            <Text as="p" look="caption" tone="muted" measure="none">
              {ticket.name}
            </Text>
          </div>
          <span>
            <SideBadge side={ticket.side} />
          </span>
        </div>
        <dl css={styles.terms}>
          <Term
            label={t({ en: "Limit price", zh: "限价" })}
            value={ticket.limitText}
          />
          <Term
            label={t({ en: "Good through", zh: "有效至" })}
            value={displayDate(ticket.validUntil, locale, "weekday")}
          />
          <Term
            label={t({ en: "About", zh: "约合" })}
            value={formatMoney(ticket.value, { whole: true })}
          />
          <Term
            label={t({ en: "Commission, about", zh: "手续费约" })}
            value={formatMoney(ticket.commission)}
          />
          <Term
            label={t({ en: "Signed by", zh: "签字" })}
            value={ticket.signedBy === null ? "—" : seatName(ticket.signedBy)}
          />
        </dl>
        <Text as="p" look="bodySmall" tone="muted" measure="none" verbatim>
          {t({
            en: "If it does not fill: {plan}",
            zh: "若未成交：{plan}",
          }).replace("{plan}", ticket.unfilledPlan)}
        </Text>
        <Disclosure summary={t({ en: "Why this order", zh: "为什么下这笔单" })}>
          <MarkdownText>{ticket.rationale}</MarkdownText>
        </Disclosure>
        {ticket.signoffNote === null ? null : (
          <Disclosure
            summary={t({ en: "The risk officer's note", zh: "风控签字意见" })}
          >
            <MarkdownText>{ticket.signoffNote}</MarkdownText>
          </Disclosure>
        )}
        {ticket.checkedThrough === null ? null : (
          <NoFillNote
            checkedThrough={ticket.checkedThrough}
            lateFill={ticket.lateFill}
          />
        )}
        {ticket.outcome === null &&
        ticket.checkedThrough !== null ? null : ticket.outcome === null ? (
          <Text as="p" look="caption" tone="muted" measure="none">
            {t({
              en: "You can record how it went from its first session, {date}.",
              zh: "从第一个交易日 {date} 起可以录入结果。",
            }).replace(
              "{date}",
              displayDate(ticket.placedFor, locale, "weekday"),
            )}
          </Text>
        ) : (
          <>
            <Text as="p" look="caption" tone="muted" measure="none">
              {t({
                en: "Record the fill when your broker shows it. If it has not filled by the close, say that it did not.",
                zh: "券商显示成交后，在这里录入。到收盘仍未成交，再点“未成交”。",
              })}
            </Text>
            <OutcomeButtons order={ticket.outcome} />
          </>
        )}
      </div>
    </Card>
  );
}
