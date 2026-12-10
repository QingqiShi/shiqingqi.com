import { useState } from "react";

/**
 * State that the parent can control. When the parent passes `controlled`, the
 * component shows that value. Otherwise it keeps its own state, which starts
 * at `defaultValue`.
 *
 * Returns a `[value, setValue]` pair. When controlled, `setValue` does
 * nothing, because the parent owns the state. When uncontrolled, `setValue`
 * updates the component's own state.
 */
export function useControlled<T>({
  controlled,
  defaultValue,
}: {
  controlled: T | undefined;
  defaultValue: T;
}): [T, (next: T) => void] {
  // Read once on mount: the component stays controlled or uncontrolled for its
  // whole life.
  const [isControlled] = useState(() => controlled !== undefined);
  const [internalValue, setInternalValue] = useState(defaultValue);

  // If a controlled component later passes `undefined`, show `defaultValue`.
  const value = isControlled ? (controlled ?? defaultValue) : internalValue;

  const setter = isControlled ? noop : setInternalValue;

  return [value, setter];
}

function noop() {
  // The parent owns the state.
}
