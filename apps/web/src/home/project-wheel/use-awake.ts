import { useEffect, useRef, useState } from "react";

const AWAKE_MS = 3000;

/** True for a few seconds after each `wake`, or until `sleep`. */
export function useAwake() {
  const [isAwake, setIsAwake] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(
    () => () => {
      clearTimeout(timerRef.current);
    },
    [],
  );
  return {
    isAwake,
    wake: () => {
      clearTimeout(timerRef.current);
      setIsAwake(true);
      timerRef.current = setTimeout(() => {
        setIsAwake(false);
      }, AWAKE_MS);
    },
    sleep: () => {
      clearTimeout(timerRef.current);
      setIsAwake(false);
    },
  };
}
