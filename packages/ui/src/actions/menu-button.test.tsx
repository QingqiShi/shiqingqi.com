import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { MenuButton } from "./menu-button.tsx";
import { MenuItem } from "./menu-item.tsx";

// jsdom has no `matchMedia`, which the open/close morph reads for a
// reduced-motion preference. Stub it so the menu can open.
beforeAll(() => {
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    media: "",
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  });
});

function autoFocusMark(on: boolean) {
  return on ? { "data-menu-autofocus": "true" } : {};
}

function TestMenu({ autoFocusIndex }: { autoFocusIndex?: number }) {
  return (
    <MenuButton
      buttonProps={{ type: "button", "aria-label": "Open menu" }}
      menuContent={
        <div>
          <MenuItem {...autoFocusMark(autoFocusIndex === 0)}>Item A</MenuItem>
          <MenuItem {...autoFocusMark(autoFocusIndex === 1)}>Item B</MenuItem>
          <MenuItem {...autoFocusMark(autoFocusIndex === 2)}>Item C</MenuItem>
        </div>
      }
    />
  );
}

function getMenuItems() {
  return screen.getAllByRole("menuitem");
}

describe("MenuButton keyboard navigation", () => {
  it("moves focus to the first menu item when the menu opens", async () => {
    const user = userEvent.setup();
    render(<TestMenu />);

    await user.click(screen.getByRole("button", { name: "Open menu" }));

    const items = getMenuItems();
    expect(items[0]).toHaveFocus();
  });

  it("cycles focus forward with ArrowDown", async () => {
    const user = userEvent.setup();
    render(<TestMenu />);

    await user.click(screen.getByRole("button", { name: "Open menu" }));
    const items = getMenuItems();

    await user.keyboard("{ArrowDown}");
    expect(items[1]).toHaveFocus();

    await user.keyboard("{ArrowDown}");
    expect(items[2]).toHaveFocus();

    // Wraps around to the first item
    await user.keyboard("{ArrowDown}");
    expect(items[0]).toHaveFocus();
  });

  it("cycles focus backward with ArrowUp", async () => {
    const user = userEvent.setup();
    render(<TestMenu />);

    await user.click(screen.getByRole("button", { name: "Open menu" }));
    const items = getMenuItems();

    // Wraps from first to last
    await user.keyboard("{ArrowUp}");
    expect(items[2]).toHaveFocus();

    await user.keyboard("{ArrowUp}");
    expect(items[1]).toHaveFocus();
  });

  it("jumps to first item on Home and last item on End", async () => {
    const user = userEvent.setup();
    render(<TestMenu autoFocusIndex={1} />);

    await user.click(screen.getByRole("button", { name: "Open menu" }));
    const items = getMenuItems();
    expect(items[1]).toHaveFocus();

    await user.keyboard("{End}");
    expect(items[2]).toHaveFocus();

    await user.keyboard("{Home}");
    expect(items[0]).toHaveFocus();
  });

  it("returns focus to the trigger on Escape", async () => {
    const user = userEvent.setup();
    render(<TestMenu />);

    const trigger = screen.getByRole("button", { name: "Open menu" });
    await user.click(trigger);
    expect(getMenuItems()[0]).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(trigger).toHaveFocus();
  });

  // The document is the React root of a Next app. There, a listener on the
  // document, such as the keys of a `NavigationSplitView`, gets the Escape that
  // the menu stops, and `defaultPrevented` tells it that the key is used.
  it("marks the Escape that closes it as used, so the detail under it does not also close", async () => {
    const user = userEvent.setup();
    render(<TestMenu />);
    await user.click(screen.getByRole("button", { name: "Open menu" }));

    const isFreeToUse = fireEvent.keyDown(getMenuItems()[0], { key: "Escape" });

    expect(isFreeToUse).toBe(false);
  });

  it("returns focus to the trigger when the backdrop is clicked", async () => {
    const user = userEvent.setup();
    const { baseElement } = render(<TestMenu />);

    const trigger = screen.getByRole("button", { name: "Open menu" });
    await user.click(trigger);
    expect(getMenuItems()[0]).toHaveFocus();

    // The backdrop is a non-focusable overlay rendered with the portalled
    // menu while the menu is open. Use fireEvent so the click lands
    // exactly on the backdrop without userEvent's focus-shifting heuristics
    // kicking in (jsdom can't model native pointer focus the same way as a
    // real browser).
    const backdrop = baseElement.querySelector('[aria-hidden="true"]');
    if (!backdrop) throw new Error("expected backdrop");
    fireEvent.click(backdrop);

    expect(trigger).toHaveFocus();
  });

  it("marks the popup as inert when the menu is closed", async () => {
    const user = userEvent.setup();
    const { baseElement } = render(<TestMenu />);

    // Before opening, the popup container should be inert so keyboard
    // users cannot tab into invisible menu items.
    const inertEl = baseElement.querySelector("[inert]");
    expect(inertEl).not.toBeNull();

    // After opening, the popup should no longer be inert.
    await user.click(screen.getByRole("button", { name: "Open menu" }));
    expect(baseElement.querySelector("[inert]")).toBeNull();
  });

  // The popup is portalled to the end of the document, so the browser's own
  // order would skip it from the trigger and leave the page from its end.
  it("tabs through an open group as if it sat right after the trigger", async () => {
    const user = userEvent.setup();
    render(
      <>
        <button type="button">Before</button>
        <MenuButton
          popupRole="group"
          buttonProps={{ type: "button", "aria-label": "Filters" }}
          menuContent={
            <>
              <button type="button">First</button>
              <button type="button">Last</button>
            </>
          }
        />
        <button type="button">After</button>
      </>,
    );
    const trigger = screen.getByRole("button", { name: "Filters" });
    await user.click(trigger);

    await user.tab();
    expect(screen.getByRole("button", { name: "First" })).toHaveFocus();
    await user.tab({ shift: true });
    expect(trigger).toHaveFocus();
    await user.tab();
    await user.tab();
    expect(screen.getByRole("button", { name: "Last" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "After" })).toHaveFocus();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });
});

describe("MenuButton in Safari", () => {
  // Safari does not focus a link or a button on a press: it moves focus to
  // the nearest focusable ancestor, or clears it, before the click. jsdom
  // focuses the pressed item as Chrome does, so the tests move focus by hand.
  it("stays open when a press on an item clears focus, so the item gets the click", async () => {
    const user = userEvent.setup();
    render(<TestMenu />);

    const trigger = screen.getByRole("button", { name: "Open menu" });
    await user.click(trigger);
    const [focusedItem, pressedItem] = getMenuItems();

    fireEvent.pointerDown(pressedItem);
    act(() => {
      focusedItem.blur();
    });

    expect(trigger).toHaveAttribute("aria-expanded", "true");
  });

  it("stays open when a press on an item moves focus to a focusable ancestor", async () => {
    const user = userEvent.setup();
    render(
      <section tabIndex={-1} aria-label="Sidebar">
        <TestMenu />
      </section>,
    );

    const trigger = screen.getByRole("button", { name: "Open menu" });
    await user.click(trigger);

    fireEvent.pointerDown(getMenuItems()[1]);
    act(() => {
      screen.getByRole("region", { name: "Sidebar" }).focus();
    });

    expect(trigger).toHaveAttribute("aria-expanded", "true");
  });

  it("closes on an Escape from the ancestor that a press left focus on, and marks it as used", async () => {
    const user = userEvent.setup();
    render(
      <section tabIndex={-1} aria-label="Sidebar">
        <TestMenu />
      </section>,
    );
    const trigger = screen.getByRole("button", { name: "Open menu" });
    const sidebar = screen.getByRole("region", { name: "Sidebar" });
    await user.click(trigger);
    fireEvent.pointerDown(getMenuItems()[1]);
    act(() => {
      sidebar.focus();
    });

    const isFreeToUse = fireEvent.keyDown(sidebar, { key: "Escape" });

    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveFocus();
    expect(isFreeToUse).toBe(false);
  });

  it("does not cancel the small move of a tap on an item, so iOS sends the click, and still cancels a drag", async () => {
    const user = userEvent.setup();
    render(<TestMenu />);
    await user.click(screen.getByRole("button", { name: "Open menu" }));
    const item = getMenuItems()[1];

    const touch = (type: string, clientX: number, clientY: number) => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      const point = { clientX, clientY };
      Object.assign(event, { touches: [point], changedTouches: [point] });
      act(() => {
        item.dispatchEvent(event);
      });
      return event;
    };

    touch("touchstart", 100, 100);
    expect(touch("touchmove", 100.4, 100).defaultPrevented).toBe(false);
    expect(touch("touchmove", 100, 140).defaultPrevented).toBe(true);
  });

  it("closes when focus leaves and the press was not in the menu", async () => {
    const user = userEvent.setup();
    render(<TestMenu />);

    const trigger = screen.getByRole("button", { name: "Open menu" });
    await user.click(trigger);

    act(() => {
      getMenuItems()[0].blur();
    });

    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });
});

describe("MenuButton controlled open state", () => {
  // A trigger, plus one control inside the popup that closes the menu from the
  // parent — the shape the Lab's bar uses.
  function ControlledMenu({
    onOpenChange,
  }: {
    onOpenChange: (open: boolean) => void;
  }) {
    const [open, setOpen] = useState(false);
    return (
      <MenuButton
        buttonProps={{ type: "button", "aria-label": "Open menu" }}
        popupRole="group"
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          onOpenChange(next);
        }}
        menuContent={
          <button
            type="button"
            onClick={() => {
              setOpen(false);
            }}
          >
            Pick
          </button>
        }
      />
    );
  }

  it("hands focus back to the trigger when the parent closes it", async () => {
    const user = userEvent.setup();
    render(<ControlledMenu onOpenChange={vi.fn()} />);

    const trigger = screen.getByRole("button", { name: "Open menu" });
    await user.click(trigger);
    await user.click(screen.getByRole("button", { name: "Pick" }));

    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveFocus();
  });
});
