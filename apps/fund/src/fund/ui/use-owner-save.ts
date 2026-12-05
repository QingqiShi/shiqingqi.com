import { postJson } from "@tuja/auth-ui/fetch-json";
import { useRouter } from "next/navigation";
import { use, useState } from "react";
import { SavingContext } from "./saving-context.ts";
import { useRefusalText } from "./use-refusal-text.ts";

/**
 * Sends what the owner enters in a form, and refreshes the page once it is
 * saved; `onSaved` gets the route's answer. `saving` names the button that saves; it stays after a save, so a
 * form that leaves cannot be sent twice. `error` is why the
 * last one was refused, and `refusedWhich` names its button; `onRefused`
 * gets the refusal itself. The `FormSheet` around the form knows while it
 * saves.
 */
export function useOwnerSave<Which extends string>(
  onSaved: (answer: unknown) => void,
  onRefused?: (cause: unknown) => void,
) {
  const router = useRouter();
  const refusalText = useRefusalText();
  const reportSaving = use(SavingContext);
  const [saving, setSaving] = useState<Which | null>(null);
  const [refused, setRefused] = useState<{
    which: Which;
    error: string;
  } | null>(null);
  const save = (which: Which, route: string, body: object = {}) => {
    if (saving !== null) return;
    setSaving(which);
    reportSaving(true);
    setRefused(null);
    postJson(route, body)
      .then((answer) => {
        reportSaving(false);
        onSaved(answer);
        router.refresh();
      })
      .catch((cause: unknown) => {
        reportSaving(false);
        setRefused({ which, error: refusalText(cause) });
        setSaving(null);
        onRefused?.(cause);
      });
  };
  return {
    save,
    saving,
    error: refused === null ? null : refused.error,
    refusedWhich: refused === null ? null : refused.which,
  };
}
