import {
  mkdtempSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { processStart, takeRunnerLock } from "./take-runner-lock.ts";

let root: string;
let alive: Map<number, string>;
const startOf = (pid: number) => alive.get(pid);

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "runner-lock-"));
  alive = new Map([
    [101, "Mon Dec  1 09:00:00 2026"],
    [102, "Mon Dec  1 10:00:00 2026"],
    [103, "Mon Dec  1 11:00:00 2026"],
  ]);
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("takeRunnerLock", () => {
  it("lets one runner process at a time hold the team folder, and the next take it once released", () => {
    const first = takeRunnerLock(root, { pid: 101, startOf });
    expect(first).not.toBeNull();
    expect(takeRunnerLock(root, { pid: 102, startOf })).toBeNull();
    first?.release();
    expect(takeRunnerLock(root, { pid: 102, startOf })).not.toBeNull();
  });

  it("gives way to a live runner process of an earlier runner, which locks run.lock, and not to a dead one", () => {
    writeFileSync(path.join(root, "run.lock"), `101 ${String(alive.get(101))}`);
    expect(takeRunnerLock(root, { pid: 102, startOf })).toBeNull();
    alive.delete(101);
    expect(takeRunnerLock(root, { pid: 102, startOf })).not.toBeNull();
  });

  it("takes over the lock of a runner process that died, also when a new process has its id", () => {
    takeRunnerLock(root, { pid: 101, startOf });
    alive.delete(101);
    const second = takeRunnerLock(root, { pid: 102, startOf });
    expect(second).not.toBeNull();

    alive.delete(102);
    alive.set(102, "Mon Dec  1 12:00:00 2026");
    expect(takeRunnerLock(root, { pid: 103, startOf })).not.toBeNull();
  });

  it("leaves the lock of the runner process that took it over when the runner process that died is released", () => {
    const dead = takeRunnerLock(root, { pid: 101, startOf });
    alive.delete(101);
    const live = takeRunnerLock(root, { pid: 102, startOf });
    dead?.release();
    expect(live).not.toBeNull();
    expect(takeRunnerLock(root, { pid: 103, startOf })).toBeNull();
  });

  it("reads a lock that its runner process made but never wrote as left by a dead runner process once it is a few seconds old", () => {
    const file = path.join(root, "runner.lock");
    writeFileSync(file, "");
    expect(takeRunnerLock(root, { pid: 102, startOf })).toBeNull();
    const old = new Date(Date.now() - 60_000);
    utimesSync(file, old, old);
    expect(takeRunnerLock(root, { pid: 102, startOf })).not.toBeNull();
  });

  it("gives way when another start takes over the dead runner process's lock first", () => {
    takeRunnerLock(root, { pid: 101, startOf });
    alive.delete(101);
    const file = path.join(root, "runner.lock");
    let other: ReturnType<typeof takeRunnerLock> = null;
    const racing = (pid: number) => {
      if (pid === 101 && other === null) {
        other = takeRunnerLock(root, { pid: 102, startOf });
      }
      return startOf(pid);
    };
    expect(takeRunnerLock(root, { pid: 103, startOf: racing })).toBeNull();
    expect(other).not.toBeNull();
    expect(readFileSync(file, "utf8")).toBe(`102 ${String(alive.get(102))}`);
  });
});

describe("processStart", () => {
  it("names a process the same whatever locale and time zone the caller has", () => {
    const saved = process.env;
    const under = (env: Record<string, string>) => {
      process.env = { ...saved, ...env };
      return processStart(process.pid);
    };
    try {
      const british = under({
        LANG: "en_GB.UTF-8",
        LC_ALL: "en_GB.UTF-8",
        TZ: "Europe/London",
      });
      const other = under({
        LANG: "zh_CN.UTF-8",
        LC_ALL: "zh_CN.UTF-8",
        TZ: "Asia/Shanghai",
      });
      expect(british).toBeDefined();
      expect(other).toBe(british);
    } finally {
      process.env = saved;
    }
  });
});
