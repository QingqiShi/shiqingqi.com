import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "#src/testing/test-utils.tsx";
import { ChatActionsContext } from "./chat-actions-context";
import { SuggestionChips } from "./suggestion-chips";

function renderChips(suggestions: ReadonlyArray<string>) {
  const sendMessage = vi.fn();
  const result = render(
    <ChatActionsContext
      value={{
        sendMessage,
        attachedMedia: null,
        setAttachedMedia: vi.fn(),
      }}
    >
      <SuggestionChips
        suggestions={suggestions}
        groupLabel="Suggested prompts"
      />
    </ChatActionsContext>,
  );
  return { ...result, sendMessage };
}

describe("SuggestionChips", () => {
  it("calls sendMessage with correct text on chip click", async () => {
    const user = userEvent.setup();
    const { sendMessage } = renderChips([
      "Recommend a thriller",
      "What's trending?",
    ]);

    await user.click(
      screen.getByRole("button", { name: "Recommend a thriller" }),
    );

    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith("Recommend a thriller");
  });

  describe("disabled state", () => {
    it("does not fire onSelect when a disabled chip is clicked", async () => {
      const user = userEvent.setup();
      const onSelect = vi.fn();

      render(
        <SuggestionChips
          suggestions={["Recommend a thriller"]}
          groupLabel="Suggested prompts"
          onSelect={onSelect}
          disabled
        />,
      );

      // Regression: chips used to have no disabled state. A click while a
      // reply was streaming reached `send()`, which dropped it at
      // `if (isLoading) return`. The native `disabled` attribute now stops the
      // click before onClick runs.
      await user.click(
        screen.getByRole("button", { name: "Recommend a thriller" }),
      );

      expect(onSelect).not.toHaveBeenCalled();
    });
  });
});
