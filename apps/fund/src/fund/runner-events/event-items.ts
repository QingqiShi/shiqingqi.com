import { z } from "zod";
import {
  RUNNER_EVENTS_VERSION,
  runnerEventItem,
  type RunnerEventItem,
} from "../runner/runner-event-item.ts";
import type { SegmentBody } from "../streams/write-segment.ts";

/** The events of a stored events segment. */
export function eventItems(body: SegmentBody<unknown>): RunnerEventItem[] {
  if (body.v !== RUNNER_EVENTS_VERSION) return [];
  return z.array(runnerEventItem).parse(body.items);
}
