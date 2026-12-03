import { z } from "zod";
import { noLongerWithFund } from "./address-problem.ts";
import { answer, type ToolAnswer } from "./answer.ts";
import { analystSeat, type TeamSeat } from "./roster.ts";
import { makeSeatFolders } from "./team-folders.ts";
import type { Timeline } from "./timeline.ts";
import type { TurnMessages } from "./turn-messages.ts";
import type { TeamOptions } from "./types.ts";
import { callForSeat } from "./work-tools.ts";

const hiredSchema = z.object({
  seat: z.object({ id: z.string(), name: z.string(), brief: z.string() }),
});
const dismissedSchema = z.object({
  seat: z.object({ id: z.string(), name: z.string() }),
});

/** What the other seats are told, with their next thing, when an analyst joins. */
export function joinedLine(seat: Pick<TeamSeat, "id" | "name">): string {
  return `The ${seat.name} (${seat.id}) has joined the team.`;
}

/** What the portfolio manager's hire answers. */
export function hiredAnswer(seat: Pick<TeamSeat, "id" | "name">): string {
  return `The ${seat.name} has joined. They start work when you send them their first assignment. Their id is ${seat.id}: use it to message them or to give them the floor.`;
}

/** What the portfolio manager's dismissal answers. */
export function dismissedAnswer(seat: Pick<TeamSeat, "name">): string {
  return `${noLongerWithFund(seat)} Their files and everything they wrote stay on file.`;
}

interface StaffingDeps {
  options: TeamOptions;
  timeline: () => Timeline;
  messages: TurnMessages;
  /** Ends everything of a seat that was let go: its note, its down state, its hand and floor. */
  drop: (seat: Pick<TeamSeat, "id" | "name">) => void;
}

/**
 * The chair's hires and dismissals during a run, as tools of the runner
 * around the platform's: the answer is true only once the runner has done
 * its part.
 */
export class Staffing {
  readonly #deps: StaffingDeps;
  #hired: ((seat: TeamSeat) => void) | undefined;

  constructor(deps: StaffingDeps) {
    this.#deps = deps;
  }

  /** What the runner does for an analyst hired during the session, as for a seat at the start. */
  onHire(hired: (seat: TeamSeat) => void): void {
    this.#hired = hired;
  }

  /**
   * The platform makes the seat, then the analyst gets its folders and the
   * sync of its own folder, and every other seat is told with its next
   * thing. The analyst starts work when something arrives for it.
   */
  async hire(chair: TeamSeat, input: unknown): Promise<ToolAnswer> {
    const { options, timeline, messages } = this.#deps;
    const { platform, folders, files, roster, log } = options;
    const result = await callForSeat(platform, "hire_analyst", input, chair.id);
    if (!result.ok) return answer(result.body, true);
    const seat = analystSeat(hiredSchema.parse(result.body).seat);
    makeSeatFolders(folders, seat.id);
    await files.hire(seat);
    roster.join(seat);
    timeline().event("hired", chair.id, { seat: seat.id });
    log(`   ${chair.id} hires ${seat.id}`);
    for (const other of roster.seats) {
      if (other.id !== chair.id && other.id !== seat.id) {
        messages.addNews(other.id, joinedLine(seat));
      }
    }
    this.#hired?.(seat);
    return answer(hiredAnswer(seat));
  }

  /**
   * At once: no turn of the analyst starts again, nothing waits for it,
   * its hand drops and the floor returns to the chair. A turn of it that
   * is running ends as it would. Every other seat is told with its next
   * thing.
   */
  async dismiss(chair: TeamSeat, input: unknown): Promise<ToolAnswer> {
    const { options, timeline, messages, drop } = this.#deps;
    const { platform, roster, log } = options;
    const result = await callForSeat(
      platform,
      "dismiss_analyst",
      input,
      chair.id,
    );
    if (!result.ok) return answer(result.body, true);
    const { seat } = dismissedSchema.parse(result.body);
    roster.leave(seat.id);
    messages.forget(seat.id);
    drop(seat);
    timeline().event("dismissed", chair.id, { seat: seat.id });
    log(`   ${chair.id} lets ${seat.id} go`);
    for (const other of roster.seats) {
      if (other.id !== chair.id) {
        messages.addNews(other.id, noLongerWithFund(seat));
      }
    }
    return answer(dismissedAnswer(seat));
  }
}
