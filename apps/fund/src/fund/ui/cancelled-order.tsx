"use client";

import { t } from "@tuja/i18n";
import { Button } from "@tuja/ui/components/button";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { TeamTextSwap } from "#src/translation/team-text.tsx";
import { useTeamText } from "#src/translation/use-team-texts.ts";
import type { CancelledOrderView } from "../views/load-desk.ts";
import { Denied } from "./denied.tsx";
import { OrderActionsRow } from "./order-actions-row.tsx";
import { OrderBadges } from "./order-badges.tsx";
import { OrderFigures } from "./order-figures.tsx";
import type { StepLead } from "./use-step-leads.ts";
import { useUserSave } from "./use-user-save.ts";

/** Why the portfolio manager cancelled an order. */
export function CancelReason({ reason }: { reason: string }) {
  const { text, translating } = useTeamText(reason);
  return (
    <Text as="p" look="bodySmall" tone="muted" verbatim>
      <TeamTextSwap
        text={t({
          en: "Why it was cancelled: {reason}",
          zh: "撤单原因：{reason}",
        }).replace("{reason}", () => text)}
        translating={translating}
      />
    </Text>
  );
}

/** An order that the PM cancelled after it opened. It tells the user to cancel it at the broker too, to record a fill if the order filled first, and then to say it is done, which takes it off the home page's list. */
export function CancelledOrder({
  order,
  fillLead,
  noteLead,
  onClose,
}: {
  order: CancelledOrderView;
  fillLead: StepLead;
  noteLead: StepLead;
  onClose: () => void;
}) {
  const { save, saving, error } = useUserSave<"done">(onClose);
  return (
    <div css={stack.item}>
      <OrderBadges side={order.side} name={order.name} status="cancelled" />
      <Text as="p" look="bodySmall" measure="none">
        {t({
          en: "The portfolio manager cancelled this order after it opened. If you placed it at your broker, cancel it there. If some of it filled before the cancel, record the fill first. Once that is done, or if you never placed it, choose Done.",
          zh: "这笔订单生效后被基金经理撤单。如果你已经在券商处下了单，请在那里撤单；如果撤单前已经有成交，先录入成交。处理完了，或者你根本没下过这笔单，就点“处理好了”。",
        })}
      </Text>
      <OrderFigures order={order} ends={false} />
      {order.reason === null ? null : <CancelReason reason={order.reason} />}
      <Denied error={error} />
      <OrderActionsRow
        order={order}
        fillLead={fillLead}
        noteLead={noteLead}
        main={
          <Button
            look="primary"
            size="sm"
            loading={saving !== null}
            disabled={saving !== null}
            onClick={() => {
              save("done", `/api/orders/${order.id}/cancel-handled`);
            }}
          >
            {t({ en: "Done", zh: "处理好了" })}
          </Button>
        }
      />
    </div>
  );
}
