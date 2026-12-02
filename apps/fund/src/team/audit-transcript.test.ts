import { describe, expect, it } from "vitest";
import { auditTranscript, withoutOwnerTraces } from "./audit-transcript.ts";

const owner = {
  home: "/Users/owner",
  repo: "/Users/owner/repos/owner-site",
  userName: "owner",
  account: ["someone@owner-site.example", "Some One"],
  names: ["owner-site.example", "owner-site"],
  secrets: ["runner-secret-value", "Some One desk@example.org"],
};

describe("auditTranscript", () => {
  it("finds a path under the home folder, and lets the account's email address pass", () => {
    const line = JSON.stringify({
      type: "attachment",
      context: {
        userEmail: "The user's email address is someone@owner-site.example.",
      },
      content: "Output has been saved to /Users/owner/.claude/projects/x.txt",
    });
    expect(auditTranscript(line, owner).leaks).toEqual([
      "the home folder's path",
    ]);
  });

  it("finds a secret of the host program and the repository's name in any case", () => {
    const line = JSON.stringify({
      content:
        "Authorization: Bearer runner-secret-value; see github.com/Owner/Owner-Site",
    });
    expect(auditTranscript(line, owner).leaks).toEqual([
      "the repository's or the site's name",
      "a secret of the host program",
    ]);
  });

  it("finds nothing in a seat's own work", () => {
    const line = JSON.stringify({
      cwd: "/Users/Shared/fund-team/seats/pm",
      content: "AAPL closed at 230.1; contact press@example.com",
    });
    expect(auditTranscript(line, owner)).toEqual({
      leaks: [],
      userName: 0,
      cutAnswers: 0,
    });
  });
});

describe("withoutOwnerTraces", () => {
  it("leaves nothing the audit finds, nor the account's words or the login name", () => {
    const text =
      "EACCES: /Users/owner/repos/owner-site/apps/fund and /Users/owner/.claude.json for someone@owner-site.example (Some One), token runner-secret-value, Owner-Site.example, user owner";
    const scrubbed = withoutOwnerTraces(text, owner);
    expect(auditTranscript(scrubbed, owner)).toEqual({
      leaks: [],
      userName: 0,
      cutAnswers: 0,
    });
    for (const word of owner.account) expect(scrubbed).not.toContain(word);
    expect(scrubbed).toContain("~/.claude.json");
  });
});
