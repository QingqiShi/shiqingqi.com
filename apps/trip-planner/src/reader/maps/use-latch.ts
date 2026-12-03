import { useState } from "react";

/** Whether `value` is true now or was true before. */
export function useLatch(value: boolean) {
  const [wasTrue, setWasTrue] = useState(value);
  if (value && !wasTrue) setWasTrue(true);
  return value || wasTrue;
}
