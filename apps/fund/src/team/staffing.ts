import { z } from "zod";
import { answer, type ToolAnswer } from "./answer.ts";
import { noLongerWithFund } from "./room.ts";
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

/** What the portfolio manager's hire answers; in a run of one seat's turn alone, the analyst starts with the team's next run. */
export function hiredAnswer(
  seat: Pick<TeamSeat, "id" | "name">,
  startsNow = true,
): string {
  const when = startsNow
    ? "is starting work now"
    : "starts work the next time the team works";
  return `The ${seat.name} has joined and ${when}. Their id is ${seat.id}: use it to message them or to give them the floor.`;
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
  drop: (seatId: string) => void;
}

/**
 * The chair's hires and dismissals during a run, as tools of the runner
 * around the platform's: the answer is true only once the runner has done
 * its part.
 */
export class Staffing {
  readonly #deps: StaffingDeps;
  #start: ((seat: TeamSeat) => void) | undefined;

  constructor(deps: StaffingDeps) {
    this.#deps = deps;
  }

  /** How an analyst hired during the day starts it, as a seat at the open does. */
  onHire(start: (seat: TeamSeat) => void): void {
    this.#start = start;
  }

  /**
   * The platform makes the seat, then the analyst gets its folders, the
   * sync of its own folder and its start of the day, and every other seat
   * is told with its next thing.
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
    this.#start?.(seat);
    return answer(hiredAnswer(seat, this.#start !== undefined));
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
    drop(seat.id);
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
