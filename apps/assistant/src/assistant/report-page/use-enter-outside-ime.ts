import { useRef, type CompositionEvent, type KeyboardEvent } from "react";

/** The text for a field that takes one line: each line break, with the spaces around it, becomes one space. */
export function oneLine(text: string) {
  return text.replaceAll(/\s*\n\s*/g, " ").trim();
}

const IME_ENTER_MS = 50;

/**
 * Calls `onEnter` when the user presses Enter in a field where they can type
 * Chinese, except when that Enter confirms a composition. Safari ends the
 * composition before the keydown of the confirming Enter, so `isComposing` is
 * false then. An Enter right after a composition ends is therefore ignored.
 */
export function useEnterOutsideIme(onEnter: () => void) {
  const compositionEndRef = useRef(Number.NEGATIVE_INFINITY);
  return {
    onCompositionEnd: (event: CompositionEvent<HTMLElement>) => {
      compositionEndRef.current = event.timeStamp;
    },
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      if (
        event.key === "Enter" &&
        !event.nativeEvent.isComposing &&
        event.timeStamp - compositionEndRef.current > IME_ENTER_MS
      ) {
        event.preventDefault();
        onEnter();
      }
    },
  };
}
