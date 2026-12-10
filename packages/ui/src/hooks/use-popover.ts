import {
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
} from "react";
import { getTabbableElements } from "../focus/get-tabbable-elements.ts";
import {
  computePopoverPosition,
  type PopoverPlacement,
} from "../surfaces/compute-popover-position.ts";
import { observeViewport } from "../surfaces/observe-viewport.ts";
import { useControlled } from "./use-controlled.ts";

export type { PopoverPlacement };

interface PopoverOptions {
  /** Controlled open state. Omit to let the hook own it. */
  open?: boolean;
  /** Initial open state when uncontrolled. Defaults to `false`. */
  defaultOpen?: boolean;
  /** Called with the next state on every open or close. */
  onOpenChange?: (open: boolean) => void;
  /** Preferred side and alignment. Defaults to `"bottom-start"`. */
  placement?: PopoverPlacement;
  /** Gap between anchor and popover, in pixels. Defaults to `8`. */
  offset?: number;
}

/** Spread onto the element that opens the popover. */
export interface PopoverTriggerProps {
  id: string;
  type: "button";
  ref: RefObject<HTMLButtonElement | null>;
  "aria-expanded": boolean;
  "aria-haspopup": "dialog";
  "aria-controls": string | undefined;
  onClick: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
}

/** Spread onto the popup element. Must be positioned `fixed`. */
interface PopoverContentProps {
  id: string;
  ref: RefObject<HTMLDivElement | null>;
  role: "dialog";
  tabIndex: -1;
  "aria-labelledby": string;
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
}

// The gap that the popover keeps from each viewport edge. It pairs with the
// `space._1` cap on the surface: the two are equal at a 16px root font size
// and close above it.
const VIEWPORT_PADDING = 8;

/**
 * Headless anchored-popup behaviour: open state, viewport-aware placement, the
 * dismissal rules (Escape, outside pointer, focus leaving), and the ARIA wiring
 * that makes a trigger a popover trigger. It moves focus into the popup on open
 * and hands it back to the trigger if the popup still holds it when it closes,
 * but it never traps focus and never locks scroll — that is `Sheet`'s job.
 *
 * This is the custom layer beneath the `Popover` component: reach for it when
 * the popup needs to be something other than a plain surface, and spread
 * `triggerProps` onto the anchor and `contentProps` onto the popup. The trigger
 * is typed as a `<button>` announcing a dialog — a listbox or menu trigger
 * needs its own `aria-haspopup` and element type, which this does not yet take.
 *
 * The popup element must be `position: fixed`: the hook writes its `top`/`left`
 * straight to the node so a scroll gesture repositions it without re-rendering.
 *
 * @returns `{ open, setOpen, toggle, place, triggerProps, contentProps }`.
 * `place` measures again and places the popup at once.
 */
export function usePopover({
  open: controlled,
  defaultOpen = false,
  onOpenChange,
  placement = "bottom-start",
  offset = 8,
}: PopoverOptions = {}) {
  const baseId = useId();
  const triggerId = `${baseId}-trigger`;
  const contentId = `${baseId}-content`;

  const triggerRef = useRef<HTMLButtonElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  // The popup unmounts on close, so the hook has to track before then whether
  // the popup holds focus.
  const ownsFocusRef = useRef(false);
  const positionRef = useRef<(() => void) | null>(null);
  const [place] = useState(() => () => {
    positionRef.current?.();
  });

  const [open, setInternalOpen] = useControlled({
    controlled,
    defaultValue: defaultOpen,
  });

  const setOpen = (next: boolean) => {
    setInternalOpen(next);
    onOpenChange?.(next);
  };

  const toggle = () => {
    setOpen(!open);
  };

  useLayoutEffect(() => {
    const trigger = triggerRef.current;
    const content = contentRef.current;
    if (!open || !trigger || !content) return;

    const position = () => {
      const rtl = getComputedStyle(trigger).direction === "rtl";
      // A portalled popup inherits the document's direction, not the anchor's,
      // so copy the anchor's direction or RTL content lays out backwards. Write
      // `dir` only when it changes: the browser does not skip a write of the
      // same value, so every write would force a new layout for the reads
      // below.
      const dir = rtl ? "rtl" : "ltr";
      if (content.dir !== dir) content.dir = dir;
      const { top, left } = computePopoverPosition({
        anchor: trigger.getBoundingClientRect(),
        // The layout size, not the visual box: the entry animation scales the
        // popup, so a transformed rect would change while the animation runs.
        popover: { width: content.offsetWidth, height: content.offsetHeight },
        placement,
        offset,
        viewport: {
          width: document.documentElement.clientWidth,
          height: document.documentElement.clientHeight,
        },
        padding: VIEWPORT_PADDING,
        rtl,
      });
      content.style.top = `${String(top)}px`;
      content.style.left = `${String(left)}px`;
    };

    position();
    positionRef.current = position;
    const unobserveViewport = observeViewport(position);
    // A popup that is placed once at open keeps that placement when async
    // content or a validation message later grows it past the edge it was
    // flipped to fit. A ResizeObserver reports once per frame, after layout, so
    // it can place the popup again. jsdom has no ResizeObserver, hence the
    // guard.
    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(position);
    observer?.observe(trigger);
    observer?.observe(content);

    return () => {
      positionRef.current = null;
      observer?.disconnect();
      unobserveViewport();
    };
  }, [open, placement, offset]);

  useLayoutEffect(() => {
    if (!open) return;
    const content = contentRef.current;
    // Read now for the cleanup, which runs after the popup unmounts. The
    // trigger stays mounted through every open and close.
    const trigger = triggerRef.current;
    if (!content) return;

    // The WAI-ARIA non-modal dialog pattern moves focus into the popup on
    // open. A portalled popup is far from the trigger in the DOM, so Tab would
    // not reach it otherwise.
    // Use `.at(0)`, not indexing: a popover of plain text has no tabbable
    // element, and indexing would type the miss as an element.
    (getTabbableElements(content).at(0) ?? content).focus();
    // Set here, not in the `focusin` listener below: that listener is added in
    // a passive effect, so it is not attached yet when this focus lands.
    ownsFocusRef.current = true;

    return () => {
      if (!ownsFocusRef.current) return;
      ownsFocusRef.current = false;
      trigger?.focus();
    };
  }, [open]);

  const dismiss = useEffectEvent(() => {
    setOpen(false);
  });

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (contentRef.current?.contains(target)) return;
      if (triggerRef.current?.contains(target)) return;
      // Focus has not moved yet, so leave `ownsFocusRef` alone. Closing gives
      // focus back to the trigger, and then the browser's click handling moves
      // it to the element that was clicked.
      dismiss();
    };

    // Listen on the document, not for a blur on either element. That way one
    // listener covers focus that starts on the trigger or inside the popup, and
    // focus that moves by Tab or by script. It only observes: it never moves
    // focus, so the popup still does not trap it.
    const handleFocusIn = (event: globalThis.FocusEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (contentRef.current?.contains(target)) return;
      // The popup no longer holds focus, so closing must not take it back.
      ownsFocusRef.current = false;
      // Focus that lands on `<body>` was lost, not moved to another element,
      // and focus on the trigger is still inside the popover. Neither closes
      // the popover.
      if (target === document.body) return;
      if (triggerRef.current?.contains(target)) return;
      dismiss();
    };

    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("focusin", handleFocusIn, true);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("focusin", handleFocusIn, true);
    };
  }, [open]);

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== "Escape" || !open) return;
    // Stop an enclosing dialog or screen from also handling the keystroke. A
    // listener on the document still receives it when the document is the React
    // root, as in a Next app, and reads `defaultPrevented`.
    event.preventDefault();
    event.stopPropagation();
    setOpen(false);
    triggerRef.current?.focus();
  };

  const triggerProps: PopoverTriggerProps = {
    id: triggerId,
    type: "button",
    ref: triggerRef,
    "aria-expanded": open,
    "aria-haspopup": "dialog",
    // Only while open: the popup unmounts on close, and an `aria-controls`
    // that points at nothing is worse than none.
    "aria-controls": open ? contentId : undefined,
    onClick: toggle,
    onKeyDown: handleKeyDown,
  };

  const contentProps: PopoverContentProps = {
    id: contentId,
    ref: contentRef,
    role: "dialog",
    tabIndex: -1,
    "aria-labelledby": triggerId,
    onKeyDown: handleKeyDown,
  };

  return { open, setOpen, toggle, place, triggerProps, contentProps };
}
