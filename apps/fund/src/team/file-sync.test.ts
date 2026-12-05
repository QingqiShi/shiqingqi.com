import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { FileSync, type FilePlatform } from "./file-sync.ts";
import { authorOf, type CommandWindow } from "./kept-folders.ts";
import type { PlatformAnswer } from "./platform-client.ts";
import { MAX_VERSIONED_BYTES } from "./sandboxed-folder.ts";

function hash(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** A file as the platform gives it. */
function stored(path: string, content: string) {
  return { path, content, sha256: hash(Buffer.from(content)) };
}

/** A folder held in memory, listed and read as the sandboxed reader does. */
function folder(
  files: Map<string, Buffer>,
  changedAt = new Map<string, number>(),
  skipped: readonly string[] = [],
) {
  return {
    list: () =>
      Promise.resolve({
        files: [...files]
          .filter(
            ([path]) => !skipped.some((dir) => path.startsWith(`${dir}/`)),
          )
          .map(([path, bytes]) => ({
            path,
            size: bytes.length,
            sha256: bytes.length > MAX_VERSIONED_BYTES ? null : hash(bytes),
            mtimeMs: changedAt.get(path) ?? 0,
          })),
        skipped: [...skipped],
      }),
    read: (paths: readonly string[]) =>
      Promise.resolve(
        new Map(
          paths.flatMap((path) => {
            const bytes = files.get(path);
            return bytes === undefined ? [] : [[path, bytes] as const];
          }),
        ),
      ),
  };
}

const inputSchema = z.object({
  path: z.string(),
  content: z.string().optional(),
  authorAmong: z.array(z.string()).optional(),
});

interface Call {
  tool: string;
  input: z.infer<typeof inputSchema>;
  seatId: string;
}

function platform(refuse: (call: Call) => PlatformAnswer | undefined) {
  const calls: Call[] = [];
  const stand: FilePlatform = {
    call: (tool, input, seatId) => {
      const call = { tool, input: inputSchema.parse(input), seatId };
      calls.push(call);
      return Promise.resolve(refuse(call) ?? { ok: true, body: {} });
    },
  };
  return { calls, stand };
}

describe("FileSync", () => {
  it("writes nothing before it starts from the platform's files", async () => {
    const files = new Map([["a.md", Buffer.from("a")]]);
    const { calls, stand } = platform(() => undefined);
    await new FileSync(folder(files), stand, () => {}).sync("pm");
    expect(calls).toEqual([]);
  });

  it("versions what changed as the seat, deletes what vanished, and leaves the rest", async () => {
    const files = new Map([
      ["same.md", Buffer.from("same")],
      ["changed.md", Buffer.from("new text")],
      ["new.md", Buffer.from("new file")],
      ["large.txt", Buffer.alloc(MAX_VERSIONED_BYTES + 1, "x")],
      ["screens/quotes_2026-11-26.json", Buffer.from("{}")],
      ["binary.bin", Buffer.from([0xff, 0xfe, 0x00])],
      ["gone.md", Buffer.from("gone")],
    ]);
    const { calls, stand } = platform(() => undefined);
    const sync = new FileSync(folder(files), stand, () => {});
    await sync.start([
      stored("same.md", "same"),
      stored("changed.md", "old text"),
      stored("gone.md", "gone"),
    ]);
    files.delete("gone.md");
    await sync.sync("analyst-tech");
    expect(
      calls.map((call) => [call.tool, call.input.path, call.seatId]),
    ).toEqual(
      expect.arrayContaining([
        ["write_file", "changed.md", "analyst-tech"],
        ["write_file", "new.md", "analyst-tech"],
        ["delete_file", "gone.md", "analyst-tech"],
      ]),
    );
    expect(calls).toHaveLength(3);
    calls.length = 0;
    await sync.sync("analyst-tech");
    expect(calls).toEqual([]);
  });

  it("keeps no version of a virtual environment or of a binary file, and does not delete the versions it kept of them before", async () => {
    const tzif = Buffer.from("TZif2\0\0\0\0\0\0\0\0\x01UTC\0");
    const files = new Map([
      ["notes.md", Buffer.from("notes")],
      ["venv/pyvenv.cfg", Buffer.from("home = /usr/bin")],
      ["venv/lib/site-packages/pandas/core.py", Buffer.from("import numpy")],
      ["zoneinfo/UTC", tzif],
    ]);
    const { calls, stand } = platform(() => undefined);
    const lines: string[] = [];
    const sync = new FileSync(
      folder(files, undefined, ["venv"]),
      stand,
      (line) => lines.push(line),
    );
    await sync.start([
      stored("venv/pyvenv.cfg", "home = /usr/bin"),
      stored("venv/lib/site-packages/pandas/core.py", "old"),
    ]);
    await sync.sync("analyst-valuation");
    await sync.sync("analyst-valuation");
    expect(calls.map((call) => [call.tool, call.input.path])).toEqual([
      ["write_file", "notes.md"],
    ]);
    expect(lines.filter((line) => line.includes("venv/"))).toHaveLength(1);
    expect(lines.filter((line) => line.includes("zoneinfo/UTC"))).toHaveLength(
      1,
    );
  });

  it("does not delete a platform file that the restore could not write", async () => {
    const files = new Map<string, Buffer>();
    const { calls, stand } = platform(() => undefined);
    const sync = new FileSync(folder(files), stand, () => {});
    await sync.start([stored("notes", "a file named as a folder")]);
    await sync.sync("pm");
    expect(calls).toEqual([]);
  });

  it("logs a refusal once and tries again when another seat syncs", async () => {
    const files = new Map([["thesis.md", Buffer.from("draft")]]);
    const { calls, stand } = platform((call) =>
      call.seatId === "pm"
        ? undefined
        : {
            ok: false,
            status: 403,
            body: { error: { code: "wrong_role", message: "Only the PM." } },
          },
    );
    const lines: string[] = [];
    const sync = new FileSync(folder(files), stand, (line) => lines.push(line));
    await sync.start([]);
    await sync.sync("analyst-tech");
    await sync.sync("analyst-tech");
    expect(calls).toHaveLength(1);
    expect(lines).toHaveLength(1);
    await sync.sync("pm");
    expect(calls.at(-1)).toMatchObject({
      tool: "write_file",
      seatId: "pm",
      input: { path: "thesis.md", content: "draft" },
    });
  });

  // Seats once wrote each other's changes, the risk officer the minutes and the thesis.
  it("gives a change to a seat only when the program saw that it alone can have made it", async () => {
    const files = new Map([["old.md", Buffer.from("left by an earlier run")]]);
    const changedAt = new Map<string, number>();
    const pm = { id: "pm", role: "pm" } as const;
    const risk = { id: "risk", role: "risk" } as const;
    const tech = { id: "analyst-tech", role: "analyst" } as const;
    const running: CommandWindow = { start: 600, command: "python3 run.py" };
    const commands = [
      {
        seat: pm,
        windows: [{ start: 100, end: 200, command: "cat > notes/named.md" }],
      },
      {
        seat: risk,
        windows: [{ start: 120, end: 400, command: "python3 screen.py" }],
      },
      { seat: tech, windows: [running] },
    ];
    const { calls, stand } = platform(() => undefined);
    const sync = new FileSync(folder(files, changedAt), stand, () => {}, {
      now: () => 1_000,
    });
    await sync.start([]);
    const write = (path: string, at: number) => {
      files.set(path, Buffer.from(path));
      changedAt.set(path, at);
    };
    write("notes/named.md", 150);
    write("notes/unnamed.md", 160);
    write("thesis.md", 500);
    write("coverage/AAPL.md", 700);
    const written = () =>
      Object.fromEntries(
        calls.map((call) => [
          call.input.path,
          call.input.authorAmong ?? call.seatId,
        ]),
      );

    await sync.sync("risk", authorOf(commands));
    expect(written()).toEqual({
      "old.md": [],
      "notes/named.md": "pm",
      "notes/unnamed.md": ["pm", "risk"],
      "thesis.md": "pm",
    });
    running.end = 750;
    await sync.sync("analyst-tech", authorOf(commands));
    expect(written()["coverage/AAPL.md"]).toBe("analyst-tech");
  });
});
