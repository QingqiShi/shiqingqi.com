import { describe, expect, it } from "vitest";
import { startFailureReason } from "./run-runner-process.ts";
import { ServerDenied } from "./server-client.ts";

describe("startFailureReason", () => {
  it("says a denied open in the report language", () => {
    const denied = new ServerDenied("open_team_session", 403, {
      error: { code: "unknown_agent", message: "…" },
    });
    expect(startFailureReason(denied, [], "zh")).toBe(
      "系统拒绝开始工作（403 unknown_agent）。",
    );
  });

  it("keeps no secret of any other error", () => {
    const reason = startFailureReason(
      new Error("ENOENT: agent-home with secret-value-123"),
      ["secret-value-123"],
      "en",
    );
    expect(reason).toBe(
      "The runner process failed before a team session began: ENOENT: agent-home with …",
    );
  });
});
