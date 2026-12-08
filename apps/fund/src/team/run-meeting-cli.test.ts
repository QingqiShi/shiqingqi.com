import { describe, expect, it } from "vitest";
import { PlatformRefusal } from "./platform-client.ts";
import { startFailureReason } from "./run-meeting-cli.ts";

describe("startFailureReason", () => {
  it("says a refused open in the report language", () => {
    const refused = new PlatformRefusal("open_meeting", 403, {
      error: { code: "unknown_seat", message: "…" },
    });
    expect(startFailureReason(refused, [], "zh")).toBe(
      "平台拒绝开始工作（403 unknown_seat）。",
    );
  });

  it("keeps no secret of any other error", () => {
    const reason = startFailureReason(
      new Error("ENOENT: agent-home with secret-value-123"),
      ["secret-value-123"],
      "en",
    );
    expect(reason).toBe(
      "The run failed before a session began: ENOENT: agent-home with …",
    );
  });
});
