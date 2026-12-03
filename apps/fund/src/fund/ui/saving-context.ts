import { createContext } from "react";

/** Takes whether a form in the sheet saves. */
export const SavingContext = createContext<(isSaving: boolean) => void>(
  () => undefined,
);
