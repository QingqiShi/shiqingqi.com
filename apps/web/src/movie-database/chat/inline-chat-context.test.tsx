import type { ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { BackOverrideProvider } from "#src/site-shell/back-override-provider.tsx";
import { render, screen, userEvent } from "#src/testing/test-utils.tsx";
import { AIChatProvider } from "./ai-chat-provider.tsx";
import { InlineChatProvider, useInlineChat } from "./inline-chat-context";

const CONVERSATION_KEY = "ai-chat-conversation:en";

function CloseHarness() {
  const { isChatActive, openChat, closeChat } = useInlineChat();
  return (
    <div>
      <span data-testid="active">{isChatActive ? "yes" : "no"}</span>
      <button type="button" onClick={openChat}>
        Open
      </button>
      <button type="button" onClick={closeChat}>
        Close
      </button>
    </div>
  );
}

function renderWithProviders(ui: ReactNode) {
  return render(
    <BackOverrideProvider>
      <AIChatProvider locale="en">
        <InlineChatProvider>{ui}</InlineChatProvider>
      </AIChatProvider>
    </BackOverrideProvider>,
  );
}

afterEach(() => {
  localStorage.removeItem(CONVERSATION_KEY);
});

describe("InlineChatProvider closeChat", () => {
  it("preserves the stored conversation id so the user can restore the conversation on reopen", async () => {
    const user = userEvent.setup();
    localStorage.setItem(CONVERSATION_KEY, "conversation-abc");

    renderWithProviders(<CloseHarness />);

    await user.click(screen.getByRole("button", { name: "Open" }));
    expect(screen.getByTestId("active")).toHaveTextContent("yes");

    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.getByTestId("active")).toHaveTextContent("no");

    // The conversation is still alive server-side (Redis, 24h TTL); the
    // saved id is the only handle the client has on it. Closing chat must
    // not orphan that conversation by clearing the storage key.
    expect(localStorage.getItem(CONVERSATION_KEY)).toBe("conversation-abc");
  });
});
