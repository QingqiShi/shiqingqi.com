import { postJson } from "@tuja/auth-ui/fetch-json";
import { useRouter } from "next/navigation";
import { use, useState } from "react";
import { SavingContext } from "./saving-context.ts";
import { useDeniedText } from "./use-denied-text.ts";

/**
 * Sends what the user enters in a form, and refreshes the page once it is
 * saved. `onSaved` receives the route's response. `saving` names the button
 * that is saving. It stays set after a successful save, so that a form that
 * is closing cannot be sent twice. `error` is why the last save was denied,
 * and `deniedWhich` names the button that sent it. `onDenied` receives the
 * denial itself. The `FormSheet` around the form knows when a save is in
 * progress.
 */
export function useUserSave<Which extends string>(
  onSaved: (answer: unknown) => void,
  onDenied?: (cause: unknown) => void,
) {
  const router = useRouter();
  const deniedText = useDeniedText();
  const reportSaving = use(SavingContext);
  const [saving, setSaving] = useState<Which | null>(null);
  const [denied, setDenied] = useState<{
    which: Which;
    error: string;
  } | null>(null);
  const save = (which: Which, route: string, body: object = {}) => {
    if (saving !== null) return;
    setSaving(which);
    reportSaving(true);
    setDenied(null);
    postJson(route, body)
      .then((answer) => {
        reportSaving(false);
        onSaved(answer);
        router.refresh();
      })
      .catch((cause: unknown) => {
        reportSaving(false);
        setDenied({ which, error: deniedText(cause) });
        setSaving(null);
        onDenied?.(cause);
      });
  };
  return {
    save,
    saving,
    error: denied === null ? null : denied.error,
    deniedWhich: denied === null ? null : denied.which,
  };
}
