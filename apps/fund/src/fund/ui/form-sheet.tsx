"use client";

import { t } from "@tuja/i18n";
import { Sheet } from "@tuja/ui/components/sheet";
import { Fragment, useState, type ReactNode } from "react";
import { SavingContext } from "./saving-context.ts";

/** One opening of a sheet that holds a form, as `useFormSheet` gives it. */
export interface FormSheetState {
  isOpen: boolean;
  /** Grows with each opening. */
  opening: number;
  /** A form of this opening saves. */
  isSaving: boolean;
  open: () => void;
  /** Closes this opening; does nothing once another one has begun. */
  close: () => void;
  /** Takes whether a form of this opening saves. */
  reportSaving: (isSaving: boolean) => void;
}

/** Whether a sheet that holds a form is open, and whether the form saves. */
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

/** A sheet that starts its content fresh at each opening, and that the owner cannot close while a form in it saves. */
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
