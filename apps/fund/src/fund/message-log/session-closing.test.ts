import { expect, it } from "vitest";
import { EMPTY_BODY } from "./empty-body.ts";
import { sessionClosing } from "./session-closing.ts";

const closed = { status: "closed" as const, minutes: null };
const lastNote = "Wrote a new version of the view.";
const pmFailed = { kind: "unsolved", toAgents: ["pm"], body: "No answer." };
const resumed = { kind: "resumed", toAgents: [], body: "" };

it("takes the portfolio manager's last note as the summary", () => {
  const summary = { kind: "text", text: lastNote };
  expect(sessionClosing(closed, { entries: [], pm: "pm", lastNote })).toEqual(
    summary,
  );
  expect(
    sessionClosing(closed, {
      entries: [pmFailed, resumed],
      pm: "pm",
      lastNote,
    }),
  ).toEqual(summary);
});

it("gives no summary when the last note is the runner's placeholder or the portfolio manager could not work at the end", () => {
  expect(
    sessionClosing(closed, {
      entries: [],
      pm: "pm",
      lastNote: EMPTY_BODY.note,
    }),
  ).toBeNull();
  expect(
    sessionClosing(closed, {
      entries: [resumed, pmFailed],
      pm: "pm",
      lastNote,
    }),
  ).toEqual({ kind: "couldNotWork" });
});
