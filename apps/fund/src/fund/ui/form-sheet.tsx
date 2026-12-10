"use client";

import { t } from "@tuja/i18n";
import { Sheet } from "@tuja/ui/components/sheet";
import { Fragment, useState, type ReactNode } from "react";
import { SavingContext } from "./saving-context.ts";

/** The state of a sheet that holds a form, as `useFormSheet` returns it. Each time the sheet opens starts a new opening. */
export interface FormSheetState {
  isOpen: boolean;
  /** Increases by one each time the sheet opens. */
  opening: number;
  /** True while a form in this opening is saving. */
  isSaving: boolean;
  open: () => void;
  /** Closes the sheet, and does nothing once the sheet has opened again. */
  close: () => void;
  /** Sets whether a form in this opening is saving. */
  reportSaving: (isSaving: boolean) => void;
}

/** The state of a sheet that holds a form: whether it is open, and whether its form is saving. */
export function useFormSheet(): FormSheetState {
  const [state, setState] = useState({
    isOpen: false,
    opening: 0,
    isSaving: false,
  });
  const { opening } = state;
  const change = (values: { isOpen?: boolean; isSaving?: boolean }) => {
    setState((current) =>
      current.opening === opening ? { ...current, ...values } : current,
    );
  };
  return {
    ...state,
    open: () => {
      setState((current) => ({
        isOpen: true,
        opening: current.opening + 1,
        isSaving: false,
      }));
    },
    close: () => {
      change({ isOpen: false });
    },
    reportSaving: (isSaving) => {
      change({ isSaving });
    },
  };
}

/** A sheet that renders its content anew each time it opens, and that the user cannot close while a form in it is saving. */
export function FormSheet({
  form,
  title,
  leading,
  liftFrom,
  children,
}: {
  form: FormSheetState;
  title: ReactNode;
  leading?: ReactNode;
  liftFrom?: () => HTMLElement | null;
  children: ReactNode;
}) {
  return (
    <Sheet
      isOpen={form.isOpen}
      onClose={form.close}
      canClose={() => !form.isSaving}
      closeLabel={t({ en: "Close", zh: "关闭" })}
      title={title}
      leading={leading}
      liftFrom={liftFrom}
    >
      <SavingContext value={form.reportSaving}>
        <Fragment key={form.opening}>{children}</Fragment>
      </SavingContext>
    </Sheet>
  );
}
