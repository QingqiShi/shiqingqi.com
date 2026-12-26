"use client";

import { XIcon } from "@phosphor-icons/react/dist/ssr/X";
import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { breakpoints } from "@tuja/ui/breakpoints.stylex";
import { color } from "@tuja/ui/color.stylex";
import { Button } from "@tuja/ui/components/button";
import { Callout } from "@tuja/ui/components/callout";
import { PageHeader } from "@tuja/ui/components/page-header";
import { Select } from "@tuja/ui/components/select";
import { StickyControls } from "@tuja/ui/components/sticky-controls";
import { Text } from "@tuja/ui/components/text";
import { TextField } from "@tuja/ui/components/text-field";
import { useToast } from "@tuja/ui/components/toast-provider";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { typeModifier, typeRole } from "@tuja/ui/primitives/type.stylex";
import { font, rhythm } from "@tuja/ui/tokens.stylex";
import { usePathname, useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type SubmitEvent,
} from "react";
import { sideOfKind } from "../domain/accounts/side-of-kind.ts";
import { accountBalanceAt } from "../domain/balance/net-worth-at.ts";
import { formatMoney } from "../domain/money/format-money.ts";
import { formatPercentChange } from "../domain/money/format-percent-change.ts";
import type { LocalMutationInput } from "../replica/create-replica-store.ts";
import { useReplica } from "../replica/use-replica.ts";
import { floatingActionTokens } from "../shell/floating-action.stylex.ts";
import { FloatingActions } from "../shell/floating-actions.tsx";
import { useIsWideLayout } from "../shell/use-is-wide-layout.ts";
import { useUndoableMutations } from "../shell/use-undoable-mutations.ts";
import { selectBalanceSeriesByAccount } from "../store/select-balance-series-by-account.ts";
import { useTransactionLookups } from "../transactions/use-transaction-lookups.ts";
import { accountDetailLine } from "./account-detail-line.ts";
import type { AccountLine } from "./build-balance-sheet.ts";
import {
  buildValuationMutations,
  type ValuationField,
} from "./build-valuation-mutations.ts";
import { currencySymbol } from "./currency-symbol.ts";
import { DayChips } from "./day-chips.tsx";
import { formatValuationAge } from "./format-valuation-age.ts";
import { selectBalanceSheet } from "./select-balance-sheet.ts";
import { useHouseholdToday } from "./use-household-today.ts";
import { useStoredIds } from "./use-stored-ids.ts";
import type { ValuationChange } from "./valuation-change.ts";
import {
  groupedDecimalText,
  valuationInputSign,
  valuationInputText,
} from "./valuation-input-sign.ts";
import { VALUATION_KINDS } from "./valuation-kinds.ts";

/**
 * "Update balances": one form with a field for each account whose balance is
 * set by Valuations, plus any other account the person adds. Enter moves to
 * the next field. Each field shows its change as the person types. A change
 * of more than a quarter must be confirmed with "Save anyway". "Save all"
 * writes one Valuation per changed field, with a single Undo for all of them.
 */
export function UpdateValuesForm() {
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const showToast = useToast();
  const runUndoable = useUndoableMutations();
  const isWide = useIsWideLayout();
  const today = useHouseholdToday();
  const [day, setDay] = useState(today);
  const sheet = useReplica((snapshot) => selectBalanceSheet(snapshot, today));
  const seriesByAccount = useReplica(selectBalanceSeriesByAccount);
  const { accountLabelById } = useTransactionLookups();
  const [extraIds, setExtraIds] = useStoredIds("finance:update-values-extra");
  const [inputs, setInputs] = useState<ReadonlyMap<string, string>>(
    () => new Map(),
  );
  const [invalid, setInvalid] = useState<ReadonlySet<string>>(() => new Set());
  const [reviewing, setReviewing] = useState(false);
  const fieldsRef = useRef(new Map<string, HTMLInputElement>());
  const saveRef = useRef<HTMLButtonElement>(null);

  const isListed = (line: AccountLine) =>
    line.hidden === null &&
    (VALUATION_KINDS.has(line.account.kind) ||
      extraIds.includes(line.account.id));
  const sections = sheet.sections
    .map((section) => ({ ...section, lines: section.lines.filter(isListed) }))
    .filter((section) => section.lines.length > 0);
  const listed = sections.flatMap((section) => section.lines);
  const addable = sheet.sections
    .flatMap((section) => section.lines)
    .filter(
      (line) =>
        line.hidden === null && !line.account.isSystem && !isListed(line),
    );
  const firstId = listed.at(0)?.account.id;

  useEffect(() => {
    if (isWide && firstId !== undefined) {
      fieldsRef.current.get(firstId)?.focus();
    }
  }, [isWide, firstId]);

  const fields: ValuationField[] = listed.map((line) => ({
    accountId: line.account.id,
    kind: line.account.kind,
    currency: line.account.currency,
    current: accountBalanceAt(
      line.account,
      seriesByAccount.get(line.account.id),
      day,
    ),
  }));
  const currentOf = new Map(
    fields.map((field) => [field.accountId, field.current]),
  );
  const pending = buildValuationMutations(fields, inputs, day);
  const changed = pending.valuations.length;
  const nameOf = (accountId: string) => accountLabelById.get(accountId) ?? "";

  const notAmount = t({ en: "Enter an amount", zh: "请输入金额" });
  const savedOne = t({ en: "1 balance updated", zh: "1 个余额已更新" });
  const savedMany = t({ en: "balances updated", zh: "个余额已更新" });
  const nothing = t({ en: "No balance changed", zh: "没有余额变化" });
  const sentenceEnd = t({ en: ". ", zh: "。" });
  const listSeparator = t({ en: "; ", zh: "；" });
  const failed = t({
    en: "The balances did not save. Try again.",
    zh: "余额未能保存，请重试。",
  });
  const updatedLabel = t({ en: "Updated {age}", zh: "{age}更新" });
  const owedLabel = t({ en: "owed", zh: "欠款" });
  const removeLabel = t({ en: "Remove from this list:", zh: "从列表移除：" });
  const checkLabel = t({ en: "check this", zh: "请核对" });

  function moveFrom(accountId: string, event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const index = listed.findIndex((line) => line.account.id === accountId);
    const next = listed.at(index + 1);
    const target = next ? fieldsRef.current.get(next.account.id) : undefined;
    if (target) target.focus();
    else saveRef.current?.focus();
  }

  function changeText(
    change: ValuationChange,
    currency: string,
    current: number,
  ) {
    const amount = formatMoney(change.changeMinor, currency, locale, {
      signDisplay: "exceptZero",
    });
    const percent = formatPercentChange(change.changeMinor, current, locale);
    return percent === null ? amount : `${amount} · ${percent}`;
  }

  function save(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = buildValuationMutations(fields, inputs, day);
    if (result.invalid.length > 0) {
      setInvalid(new Set(result.invalid));
      fieldsRef.current.get(result.invalid.at(0) ?? "")?.focus();
      return;
    }
    if (result.large.length > 0 && !reviewing) {
      setReviewing(true);
      return;
    }
    const mutations = result.valuations.map((args): LocalMutationInput => ({
      name: "putValuation",
      args,
    }));
    const count = mutations.length;
    if (count === 0) {
      showToast({ message: nothing, durationMs: 4000 });
    } else {
      const message =
        count === 1
          ? savedOne
          : `${new Intl.NumberFormat(locale).format(count)} ${savedMany}`;
      try {
        runUndoable(mutations, { message });
      } catch {
        showToast({ message: failed });
        return;
      }
    }
    router.push(pathname, { scroll: false });
  }

  return (
    <form onSubmit={save} css={[stack.group, styles.form]} noValidate>
      <PageHeader
        size="sm"
        title={t({ en: "Update balances", zh: "批量更新余额" })}
        description={t({
          en: "Type each balance as it is today. Fields you leave alone are skipped. Amounts owed are positive.",
          zh: "填写每个账户今天的余额。未改动的不会保存。欠款填正数。",
        })}
      />
      <DayChips value={day} today={today} onChange={setDay} />
      {sections.length === 0 ? (
        <Text look="bodySmall" tone="muted">
          {t({
            en: "No investment, property or loan accounts, and no money owed to you, yet. Add any account below.",
            zh: "还没有投资、房产、贷款或应收款账户。可在下方添加任意账户。",
          })}
        </Text>
      ) : null}
      {sections.map((section) => (
        <fieldset key={section.group.id} css={[stack.item, styles.fieldset]}>
          <legend css={[typeRole.label, styles.legend]}>
            {section.group.name}
          </legend>
          {section.lines.map((line) => {
            const { account } = line;
            const current = currentOf.get(account.id) ?? 0;
            const typed = inputs.get(account.id);
            const change = pending.changes.get(account.id);
            const isLiability = sideOfKind(account.kind) === "liability";
            const withOwed = (name: string) =>
              isLiability ? `${name} · ${owedLabel}` : name;
            const facts = [
              line.lastValuationOn === null
                ? ""
                : updatedLabel.replace(
                    "{age}",
                    formatValuationAge(line.lastValuationOn, today, locale),
                  ),
              accountDetailLine(account, line.ownerName),
            ].filter((fact) => fact !== "");
            const changeId = `change-${account.id}`;
            return (
              <div key={account.id} css={styles.field}>
                <div aria-hidden css={styles.fieldText}>
                  <Text as="span" weight="medium" css={styles.fieldName}>
                    {withOwed(account.name)}
                  </Text>
                  <Text
                    as="span"
                    look="caption"
                    tone="muted"
                    css={styles.fieldFacts}
                  >
                    {facts.join(" · ")}
                  </Text>
                </div>
                <div css={styles.input}>
                  <TextField
                    ref={(element) => {
                      if (element) fieldsRef.current.set(account.id, element);
                      else fieldsRef.current.delete(account.id);
                    }}
                    label={withOwed(nameOf(account.id))}
                    labelHidden
                    error={invalid.has(account.id) ? notAmount : undefined}
                    inputMode="decimal"
                    autoComplete="off"
                    enterKeyHint="next"
                    leading={currencySymbol(account.currency, locale)}
                    aria-describedby={change ? changeId : undefined}
                    value={
                      typed ??
                      valuationInputText(
                        current,
                        account.kind,
                        account.currency,
                      )
                    }
                    controlCss={typeModifier.numeric}
                    onFocus={(event) => {
                      event.currentTarget.select();
                    }}
                    onBlur={() => {
                      const shown = pending.valuations.find(
                        (valuation) => valuation.accountId === account.id,
                      );
                      if (!shown) return;
                      const next = new Map(inputs);
                      next.set(
                        account.id,
                        groupedDecimalText(
                          shown.amountMinor * valuationInputSign(account.kind),
                          account.currency,
                        ),
                      );
                      setInputs(next);
                    }}
                    onKeyDown={(event) => {
                      moveFrom(account.id, event);
                    }}
                    onChange={(event) => {
                      const next = new Map(inputs);
                      next.set(account.id, event.target.value);
                      setInputs(next);
                      setReviewing(false);
                      if (invalid.has(account.id)) {
                        const rest = new Set(invalid);
                        rest.delete(account.id);
                        setInvalid(rest);
                      }
                    }}
                  />
                </div>
                <Text
                  as="span"
                  id={changeId}
                  look="caption"
                  numeric
                  tone={change?.isLarge === true ? "warning" : "muted"}
                  weight={change?.isLarge === true ? "semibold" : undefined}
                  css={styles.change}
                >
                  {change
                    ? changeText(
                        change,
                        account.currency,
                        current * valuationInputSign(account.kind),
                      ) + (change.isLarge ? ` · ${checkLabel}` : "")
                    : ""}
                </Text>
                {extraIds.includes(account.id) ? (
                  <Button
                    size="sm"
                    look="ghost"
                    icon={<XIcon weight="bold" />}
                    aria-label={`${removeLabel} ${nameOf(account.id)}`}
                    css={styles.remove}
                    onClick={() => {
                      setExtraIds(extraIds.filter((id) => id !== account.id));
                    }}
                  />
                ) : null}
              </div>
            );
          })}
        </fieldset>
      ))}
      {addable.length > 0 ? (
        <Select
          size="sm"
          label={t({
            en: "Add an account to this list",
            zh: "将账户加入此列表",
          })}
          placeholder={t({ en: "Choose an account", zh: "选择账户" })}
          value=""
          options={addable.map((line) => ({
            value: line.account.id,
            label: [
              line.account.name,
              accountDetailLine(line.account, line.ownerName),
            ]
              .filter((part) => part !== "")
              .join(" · "),
          }))}
          onChange={(event) => {
            if (event.target.value)
              setExtraIds([...extraIds, event.target.value]);
          }}
        />
      ) : null}
      <StickyControls css={[stack.item, styles.actions]}>
        {reviewing ? (
          <Callout
            intent="warning"
            css={styles.floatingCallout}
            title={t({
              en: "Some balances changed a lot",
              zh: "部分余额变动较大",
            })}
          >
            {`${pending.large
              .map((accountId) => {
                const change = pending.changes.get(accountId);
                const field = fields.find(
                  (candidate) => candidate.accountId === accountId,
                );
                return change && field
                  ? `${nameOf(accountId)} ${changeText(
                      change,
                      field.currency,
                      field.current * valuationInputSign(field.kind),
                    )}`
                  : nameOf(accountId);
              })
              .join(listSeparator)}${sentenceEnd}${t({
              en: "Check for a typo, then save anyway.",
              zh: "请检查是否输错，确认后仍可保存。",
            })}`}
          </Callout>
        ) : null}
        <FloatingActions>
          <Button href={pathname}>{t({ en: "Cancel", zh: "取消" })}</Button>
          <Button ref={saveRef} type="submit" look="primary">
            {reviewing
              ? t({ en: "Save anyway", zh: "仍然保存" })
              : changed === 0
                ? t({ en: "Save all", zh: "全部保存" })
                : `${t({ en: "Save all", zh: "全部保存" })} (${new Intl.NumberFormat(locale).format(changed)})`}
          </Button>
        </FloatingActions>
      </StickyControls>
    </form>
  );
}

const styles = stylex.create({
  form: {
    maxInlineSize: "44rem",
  },
  fieldset: {
    margin: 0,
    padding: 0,
    borderWidth: 0,
    minInlineSize: 0,
  },
  legend: {
    padding: 0,
    marginBlockEnd: rhythm.item,
    fontWeight: font.weight_6,
  },
  field: {
    display: "grid",
    gridTemplateColumns: {
      default: "minmax(0, 3fr) minmax(0, 2fr) auto",
      [breakpoints.md]: "minmax(0, 1fr) 11rem 9rem auto",
    },
    gridTemplateAreas: {
      default: '"text text text" "input change remove"',
      [breakpoints.md]: '"text input change remove"',
    },
    alignItems: "center",
    columnGap: rhythm.tight,
    rowGap: rhythm.inline,
  },
  fieldText: {
    gridArea: "text",
    display: "flex",
    flexDirection: "column",
    minInlineSize: 0,
  },
  fieldName: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  fieldFacts: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  input: {
    gridArea: "input",
    minInlineSize: 0,
  },
  change: {
    gridArea: "change",
    minInlineSize: 0,
  },
  remove: {
    gridArea: "remove",
  },
  // The warning tint is translucent, so the fields that scroll behind the
  // callout would show through it.
  floatingCallout: {
    backgroundColor: color.background,
    backgroundImage: `linear-gradient(${color.warningSubtle}, ${color.warningSubtle})`,
  },
  actions: {
    insetBlockStart: "auto",
    insetBlockEnd: floatingActionTokens.insetBlockEnd,
  },
});
