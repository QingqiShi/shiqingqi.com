import { expect, it } from "vitest";
import { EMPTY_BODY } from "./empty-body.ts";
import { sessionClosing } from "./session-closing.ts";

const closed = { status: "closed" as const, minutes: null };
const note = (agent: string, body: string, kind = "note") => ({
  agent,
  kind,
  body,
});
const entries = [
  note("pm", "Checked the views."),
  note("pm", "Wrote a new version of the view."),
  note("researcher", "Not the portfolio manager's."),
  note("pm", "Not a note.", "private_message"),
];

it("takes the portfolio manager's last note as the summary", () => {
  expect(
    sessionClosing(closed, { entries, pm: "pm", pmCouldNotWork: false }),
  ).toEqual({ kind: "summary", text: "Wrote a new version of the view." });
});

it("gives no summary when the last note is the runner's placeholder or the portfolio manager could not work", () => {
  expect(
    sessionClosing(closed, {
      entries: [...entries, note("pm", EMPTY_BODY.note)],
      pm: "pm",
      pmCouldNotWork: false,
    }),
  ).toBeNull();
  expect(
    sessionClosing(closed, { entries, pm: "pm", pmCouldNotWork: true }),
  ).toEqual({ kind: "couldNotWork" });
});
