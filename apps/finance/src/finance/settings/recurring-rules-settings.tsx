"use client";

import { PlusIcon } from "@phosphor-icons/react/dist/ssr/Plus";
import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Badge } from "@tuja/ui/components/badge";
import { Button } from "@tuja/ui/components/button";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { MetaLine } from "@tuja/ui/components/meta-line";
import { Text } from "@tuja/ui/components/text";
import { cluster } from "@tuja/ui/primitives/stack.stylex";
import { typeModifier } from "@tuja/ui/primitives/type.stylex";
import { useRef } from "react";
import { displayDay } from "../domain/dates/display-day.ts";
import { formatMoney } from "../domain/money/format-money.ts";
import { useReplica } from "../replica/use-replica.ts";
import { liveRowSelectors } from "../store/live-row-selectors.ts";
import type { RecurringRuleRow } from "../sync/row-schemas.ts";
import { EditSheet } from "./edit-sheet.tsx";
import { RecurringRuleEditorFields } from "./recurring-rule-editor-fields.tsx";
import { SettingsPanel } from "./settings-panel.tsx";
import { templateAmount } from "./simple-template-accounts.ts";
import { useApplyMutations } from "./use-apply-mutations.ts";
import { useDescribeSchedule } from "./use-describe-schedule.ts";
import { useRecurringRuleEditor } from "./use-recurring-rule-editor.ts";

/** The Recurring rules: make one from scratch, change its schedule, amount, accounts, Payee and Category, pause or resume, delete. */
export function RecurringRulesSettings() {
  const locale = useLocale();
  const recurringRules = useReplica(liveRowSelectors.recurringRules);
  const payeeRef = useRef<HTMLInputElement>(null);
  const apply = useApplyMutations();
  const nameRef = useRef<HTMLInputElement>(null);
  const {
    draft,
    setDraft,
    error,
    templateEditable,
    autoPostBlocked,
    templateCurrency,
    openNew,
    openRecurringRule,
    save,
  } = useRecurringRuleEditor();

  const describeSchedule = useDescribeSchedule();
  const nextLabel = t({ en: "next", zh: "下次" });
  const pausedLabel = t({ en: "Paused", zh: "已暂停" });
  const autoLabel = t({ en: "Posts automatically", zh: "自动入账" });
  const pauseLabel = t({ en: "Pause", zh: "暂停" });
  const resumeLabel = t({ en: "Resume", zh: "恢复" });
  const messages = {
    paused: t({ en: "Recurring rule paused", zh: "周期规则已暂停" }),
    resumed: t({ en: "Recurring rule resumed", zh: "周期规则已恢复" }),
    deleted: t({ en: "Recurring rule deleted", zh: "周期规则已删除" }),
  };

  function summary(recurringRule: RecurringRuleRow) {
    return (
      <MetaLine
        facts={[
          formatMoney(
            templateAmount(recurringRule.template),
            templateCurrency(recurringRule),
            locale,
          ),
          recurringRule.pausedAt === null
            ? `${nextLabel} ${displayDay(recurringRule.nextOn, locale, "day")}`
            : null,
          describeSchedule(recurringRule),
        ]}
      />
    );
  }

  function toggle(recurringRule: RecurringRuleRow) {
    const pausing = recurringRule.pausedAt === null;
    apply(
      [
        {
          name: "upsertRecurringRule",
          args: { id: recurringRule.id, paused: pausing },
        },
      ],
      {
        message: pausing ? messages.paused : messages.resumed,
      },
    );
  }

  return (
    <SettingsPanel
      title={t({ en: "Recurring rules", zh: "周期规则" })}
      description={t({
        en: "Each recurring rule adds an expected transaction before it happens. Confirm it on the day, or let the bank sync match it.",
        zh: "每条规则会提前生成待确认交易；到期时确认，或由银行同步自动匹配。",
      })}
      actions={
        <Button size="sm" icon={<PlusIcon weight="bold" />} onClick={openNew}>
          {t({ en: "New recurring rule", zh: "新建周期规则" })}
        </Button>
      }
    >
      {recurringRules.length === 0 ? (
        <Text look="bodySmall" tone="muted">
          {t({
            en: "No recurring rules yet. Start a new recurring rule, or make one from a transaction that repeats.",
            zh: "还没有规则。可在这里新建，或从重复出现的交易创建。",
          })}
        </Text>
      ) : (
        <List>
          {recurringRules.map((recurringRule) => (
            <ListRow
              key={recurringRule.id}
              detail={summary(recurringRule)}
              trailing={
                <span css={cluster.inline}>
                  {recurringRule.autoPost ? (
                    <Badge size="sm" intent="neutral">
                      {autoLabel}
                    </Badge>
                  ) : null}
                  {recurringRule.pausedAt === null ? null : (
                    <Badge size="sm" intent="warning">
                      {pausedLabel}
                    </Badge>
                  )}
                </span>
              }
              actions={
                <Button
                  size="sm"
                  look="ghost"
                  aria-label={`${recurringRule.pausedAt === null ? pauseLabel : resumeLabel}: ${recurringRule.name}`}
                  onClick={() => {
                    toggle(recurringRule);
                  }}
                >
                  {recurringRule.pausedAt === null ? pauseLabel : resumeLabel}
                </Button>
              }
              onClick={() => {
                openRecurringRule(recurringRule);
              }}
            >
              <span css={typeModifier.verbatim}>{recurringRule.name}</span>
            </ListRow>
          ))}
        </List>
      )}
      <EditSheet
        isOpen={draft !== null}
        onClose={() => {
          setDraft(null);
        }}
        title={
          draft?.recurringRule === null
            ? t({ en: "New recurring rule", zh: "新建周期规则" })
            : t({ en: "Edit recurring rule", zh: "编辑周期规则" })
        }
        initialFocusRef={draft?.recurringRule === null ? payeeRef : nameRef}
        onSave={save}
        destructive={
          draft?.recurringRule
            ? {
                label: t({ en: "Delete", zh: "删除" }),
                onAction: () => {
                  const id = draft.recurringRule?.id;
                  if (id === undefined) return;
                  apply(
                    [
                      {
                        name: "upsertRecurringRule",
                        args: { id, deleted: true },
                      },
                    ],
                    {
                      message: messages.deleted,
                    },
                  );
                },
              }
            : undefined
        }
      >
        {draft ? (
          <RecurringRuleEditorFields
            draft={draft}
            setDraft={setDraft}
            error={error}
            templateEditable={templateEditable}
            autoPostBlocked={autoPostBlocked}
            payeeRef={payeeRef}
            nameRef={nameRef}
          />
        ) : null}
      </EditSheet>
    </SettingsPanel>
  );
}
