import { createContext } from "react";

/** Called by a form in the sheet with whether it is saving. */
export const SavingContext = createContext<(isSaving: boolean) => void>(
  () => undefined,
);
