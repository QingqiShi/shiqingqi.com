import { useId, type AriaAttributes } from "react";
import type { SettingRowControl } from "./setting-row-context.ts";

interface UseFieldAriaOptions {
  /**
   * The id of the control. Without it, the hook generates one. The ids of the
   * description and the error derive from whichever id is used, so they stay
   * unique and the same across renders.
   */
  id?: string;
  /** A caller-provided `aria-describedby`, merged ahead of the field's own ids. */
  ariaDescribedBy?: string;
  /** A caller-provided `aria-invalid`; an active error always forces `true`. */
  ariaInvalid?: AriaAttributes["aria-invalid"];
  /** Description text, if any. Empty strings count as absent. */
  description?: string;
  /** Error text, if any. Empty strings count as absent. */
  error?: string;
  /** Live status text, if any. Empty strings count as absent. */
  status?: string;
  /**
   * The ids of the `SettingRow` whose `control` slot holds the control, from
   * `useSettingRowControl`. The control takes them, so the row's label names
   * it and the row's description describes it.
   */
  settingRow?: SettingRowControl | null;
}

/**
 * The label, description and error wiring that every form field shares
 * (`TextField`, `Textarea`, `Checkbox`, `Select`). It derives the ids,
 * `aria-describedby` and `aria-invalid` in one place, so the fields do not
 * drift apart.
 *
 * An empty `description`, `error` or `status` counts as absent, so a control
 * never points `aria-describedby` at an empty node.
 *
 * @internal
 */
export function useFieldAria({
  id,
  ariaDescribedBy,
  ariaInvalid,
  description,
  error,
  status,
  settingRow: row = null,
}: UseFieldAriaOptions) {
  const reactId = useId();
  const fieldId = id ?? row?.id ?? reactId;
  const descriptionId = `${fieldId}-description`;
  const errorId = `${fieldId}-error`;
  const statusId = `${fieldId}-status`;

  const hasDescription = description !== undefined && description !== "";
  const hasError = error !== undefined && error !== "";
  const hasStatus = status !== undefined && status !== "";

  const describedIds = [
    ariaDescribedBy,
    row?.descriptionId,
    hasDescription ? descriptionId : null,
    hasStatus ? statusId : null,
    hasError ? errorId : null,
  ].filter(Boolean);
  const describedBy =
    describedIds.length > 0 ? describedIds.join(" ") : undefined;

  return {
    fieldId,
    descriptionId,
    errorId,
    statusId,
    hasDescription,
    hasError,
    describedBy,
    ariaInvalid: hasError ? true : ariaInvalid,
    inSettingRow: row !== null,
  };
}
