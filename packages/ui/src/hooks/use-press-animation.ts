import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type RefObject,
  type PointerEvent as ReactPointerEvent,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { duration } from "../primitives/motion.stylex.ts";

// Parsed from the same token as the `transform` part of `pressTransition` in
// `button-shared.stylex.ts`, so the two cannot differ.
const PRESS_ANIMATION_DURATION = Number.parseInt(duration._150, 10);

const MAX_NUDGE_OFFSET = 4;

function isPointerOutside(
  rect: DOMRect | undefined,
  clientX: number,
  clientY: number,
): boolean {
  return (
    !rect ||
    clientX < rect.left ||
    clientX > rect.right ||
    clientY < rect.top ||
    clientY > rect.bottom
  );
}

function isActivationKey(event: KeyboardEvent<HTMLElement>): boolean {
  if (event.key === "Enter") return true;
  // A link activates on Enter only. Space scrolls the page, so it is not a press.
  return event.key === " " && event.currentTarget.tagName !== "A";
}

interface UsePressAnimationOptions<T extends HTMLElement> {
  disabled?: boolean;
  targetRef: RefObject<T | null>;
}

interface UsePressAnimationReturn<T extends HTMLElement> {
  isPressed: boolean;
  releasedOutside: boolean;
  nudgeOffset: { x: number; y: number };
  handlers: {
    onPointerDown: (event: ReactPointerEvent<T>) => void;
    onPointerUp: (event: ReactPointerEvent<T>) => void;
    onPointerMove: (event: ReactPointerEvent<T>) => void;
    onPointerCancel: () => void;
    onKeyDown: (event: KeyboardEvent<T>) => void;
    onKeyUp: (event: KeyboardEvent<T>) => void;
    onBlur: () => void;
    onContextMenu: (event: MouseEvent<T>) => void;
  };
  /** Returns true when the click is allowed, and false when the pointer was released outside. */
  shouldAllowClick: () => boolean;
}

export function usePressAnimation<T extends HTMLElement>({
  disabled,
  targetRef,
}: UsePressAnimationOptions<T>): UsePressAnimationReturn<T> {
  const pressStartTimeRef = useRef<number>(0);
  const releaseTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const isKeyPressRef = useRef(false);
  const isPressedRef = useRef(false);
  const releasedOutsideRef = useRef(false);
  // The element's bounds, read once at press start so that pointer-move does
  // not force a layout read (`getBoundingClientRect`) on every event.
  const pressRectRef = useRef<DOMRect | null>(null);

  const [isPressed, setIsPressed] = useState(false);
  const [releasedOutside, setReleasedOutside] = useState(false);
  const [nudgeOffset, setNudgeOffset] = useState({ x: 0, y: 0 });
  // A copy of `nudgeOffset` that `applyNudge` can read without render state, so
  // that it skips updates that change nothing. Pointer-move fires dozens of
  // times a second, and an unchanged offset must not re-render.
  const nudgeOffsetRef = useRef({ x: 0, y: 0 });

  function applyNudge(x: number, y: number) {
    if (nudgeOffsetRef.current.x === x && nudgeOffsetRef.current.y === y) {
      return;
    }
    nudgeOffsetRef.current = { x, y };
    setNudgeOffset({ x, y });
  }

  function clearReleaseTimeout() {
    if (releaseTimeoutRef.current !== null) {
      clearTimeout(releaseTimeoutRef.current);
      releaseTimeoutRef.current = null;
    }
  }

  function handlePress() {
    if (disabled) return;
    clearReleaseTimeout();

    const el = targetRef.current;

    if (isPressedRef.current && el) {
      // Instant reset: disable transition, force scale 1.0
      el.style.transition = "none";
      el.style.transform = "scale(1) translate(0, 0)";
      el.style.filter = "brightness(1)";

      // Force browser to synchronously commit the scale(1) state
      el.getBoundingClientRect();

      // Re-enable transition and clear inline styles
      // CSS sees value change: scale(1) → scale(1.05) → animates
      el.style.transition = "";
      el.style.transform = "";
      el.style.filter = "";
    }

    setIsPressed(true);
    isPressedRef.current = true;
    setReleasedOutside(false);
    applyNudge(0, 0);
    pressStartTimeRef.current = performance.now();
  }

  function handleRelease(isOutside: boolean) {
    if (!isPressedRef.current) return;

    const elapsed = performance.now() - pressStartTimeRef.current;
    const remaining = PRESS_ANIMATION_DURATION - elapsed;

    if (remaining > 0) {
      // Quick click: wait for press animation to complete
      setReleasedOutside(isOutside);
      releaseTimeoutRef.current = setTimeout(() => {
        setIsPressed(false);
        isPressedRef.current = false;
        applyNudge(0, 0);
      }, remaining);
    } else {
      // Normal release
      setReleasedOutside(isOutside);
      setIsPressed(false);
      isPressedRef.current = false;
      applyNudge(0, 0);
    }
  }

  function onPointerDown(event: ReactPointerEvent<T>) {
    if (disabled) return;

    // Capture pointer to receive pointerup even outside the element
    targetRef.current?.setPointerCapture(event.pointerId);
    pointerIdRef.current = event.pointerId;
    isKeyPressRef.current = false;
    handlePress();
    // Read the bounds now, so pointer-move can reuse them instead of measuring
    // layout on every event.
    pressRectRef.current = targetRef.current?.getBoundingClientRect() ?? null;
  }

  function onPointerUp(event: ReactPointerEvent<T>) {
    if (pointerIdRef.current !== null) {
      targetRef.current?.releasePointerCapture(pointerIdRef.current);
      pointerIdRef.current = null;
    }
    // Check actual pointer position since pointerleave doesn't fire with pointer capture
    const rect = targetRef.current?.getBoundingClientRect();
    const isOutside = isPointerOutside(rect, event.clientX, event.clientY);
    releasedOutsideRef.current = isOutside; // Set synchronously before click fires
    handleRelease(isOutside);
  }

  function onPointerMove(event: ReactPointerEvent<T>) {
    if (!isPressed) return;

    // Use the bounds from press start (see onPointerDown), not a new layout
    // read on every move.
    const rect = pressRectRef.current;
    if (!rect) return;

    // Snap back to rest while the pointer is inside the button.
    if (!isPointerOutside(rect, event.clientX, event.clientY)) {
      applyNudge(0, 0);
      return;
    }

    // Nudge toward the pointer, capped at MAX_NUDGE_OFFSET.
    const dx = event.clientX - (rect.left + rect.width / 2);
    const dy = event.clientY - (rect.top + rect.height / 2);
    const distance = Math.sqrt(dx * dx + dy * dy);
    if (distance > 0) {
      const scale = Math.min(MAX_NUDGE_OFFSET / distance, 1);
      applyNudge(dx * scale, dy * scale);
    }
  }

  // The browser sends this instead of pointerup when a touch becomes a scroll
  // or a link starts a native drag. It releases the capture itself. No click
  // follows, so do not set releasedOutsideRef: it would block the next click.
  function onPointerCancel() {
    pointerIdRef.current = null;
    handleRelease(true);
  }

  // Do not call preventDefault on Space: it stops the click that the browser
  // sends on keyup. A button does not scroll the page on Space without it.
  function onKeyDown(event: KeyboardEvent<T>) {
    if (disabled || event.repeat || !isActivationKey(event)) return;
    isKeyPressRef.current = true;
    handlePress();
  }

  function onKeyUp(event: KeyboardEvent<T>) {
    if (isActivationKey(event)) {
      isKeyPressRef.current = false;
      handleRelease(false);
    }
  }

  // When focus moves during a key press, the keyup goes to a different element.
  function onBlur() {
    if (isKeyPressRef.current) {
      isKeyPressRef.current = false;
      handleRelease(true);
    }
  }

  // End the press when a context menu opens.
  function onContextMenu(_event: MouseEvent<T>) {
    if (isPressed) {
      handleRelease(true);
    }
  }

  // Returns true when the click is allowed, and clears the flag.
  function shouldAllowClick() {
    if (releasedOutsideRef.current) {
      releasedOutsideRef.current = false;
      return false;
    }
    return true;
  }

  // Clear the release timeout when the component unmounts.
  useEffect(() => {
    return () => {
      if (releaseTimeoutRef.current !== null) {
        clearTimeout(releaseTimeoutRef.current);
      }
    };
  }, []);

  // Release press state when window loses focus (e.g., Alt-Tab).
  const releaseOnBlur = useEffectEvent(() => {
    if (isPressedRef.current) {
      handleRelease(true);
    }
  });

  useEffect(() => {
    const handleWindowBlur = () => {
      releaseOnBlur();
    };
    window.addEventListener("blur", handleWindowBlur);
    return () => {
      window.removeEventListener("blur", handleWindowBlur);
    };
  }, []);

  return {
    isPressed,
    releasedOutside,
    nudgeOffset,
    handlers: {
      onPointerDown,
      onPointerUp,
      onPointerMove,
      onPointerCancel,
      onKeyDown,
      onKeyUp,
      onBlur,
      onContextMenu,
    },
    shouldAllowClick,
  };
}
