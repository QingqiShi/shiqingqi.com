import { vi } from "vitest";

/** The instant that is `time` (`HH:MM`) in New York on `date`, assuming summer time (UTC−4). */
export function inNewYork(date: string, time = "08:00"): Date {
  const [hours, minutes] = time.split(":").map(Number);
  return new Date(
    Date.UTC(
      Number(date.slice(0, 4)),
      Number(date.slice(5, 7)) - 1,
      Number(date.slice(8, 10)),
      hours + 4,
      minutes,
    ),
  );
}

/**
 * Sets `new Date()` to `time` on `date` in New York. Only `Date` is faked,
 * so timers and the database run as usual. Undo it with `vi.useRealTimers()`.
 */
export function setNewYorkClock(date: string, time = "08:00"): void {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(inNewYork(date, time));
}
