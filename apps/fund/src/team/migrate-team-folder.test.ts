import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DeliveryFile } from "./delivery-file.ts";
import {
  migrateTeamFolder,
  moveFormerTeamAside,
} from "./migrate-team-folder.ts";
import { runnerEventLines } from "./runner-events.ts";
import type { TeamFolders } from "./team-folders.ts";

const SESSION = "00000000-0000-4000-8000-000000000001";
const KEY = "2026-12-04";

let folders: TeamFolders;

function put(file: string, text: string): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, text);
}

beforeEach(() => {
  const root = mkdtempSync(path.join(tmpdir(), "team-folder-"));
  folders = {
    root,
    research: path.join(root, "research"),
    files: path.join(root, "files"),
    logs: path.join(root, "logs"),
    private: path.join(root, "private"),
    workspace: path.join(root, "workspace"),
    agents: path.join(root, "agents"),
    agentHome: path.join(root, "agent-home"),
    browser: path.join(root, "browser"),
    formerTeam: path.join(root, "former-team"),
    hidden: [],
  };
});

afterEach(() => {
  rmSync(folders.root, { recursive: true, force: true });
});

describe("moveFormerTeamAside", () => {
  it("moves the former team's copies out of the agents' folders once for each cutover", () => {
    const former = [
      "files/playbook.md",
      "private/pm/notes.md",
      "workspace/pm/sizes.txt",
      `logs/sessions/${KEY}.md`,
      "logs/trade-log.json",
      `logs/metrics/${KEY}.json`,
    ];
    for (const file of former) put(path.join(folders.root, file), "former");

    migrateTeamFolder(folders);
    expect(existsSync(path.join(folders.files, "playbook.md"))).toBe(true);

    expect(moveFormerTeamAside(folders, "0017_first")).toBe(true);
    put(path.join(folders.private, "pm", "screen.py"), "between");
    expect(moveFormerTeamAside(folders, "0017_first")).toBe(false);
    expect(existsSync(path.join(folders.private, "pm", "screen.py"))).toBe(
      true,
    );

    expect(moveFormerTeamAside(folders, "0018_second")).toBe(true);
    put(path.join(folders.files, "thesis.md"), "new");
    expect(moveFormerTeamAside(folders, "0018_second")).toBe(false);

    for (const file of former) {
      expect(existsSync(path.join(folders.root, file))).toBe(false);
      expect(
        readFileSync(path.join(folders.formerTeam, "0017_first", file), "utf8"),
      ).toBe("former");
    }
    expect(
      readFileSync(
        path.join(folders.formerTeam, "0018_second", "private/pm/screen.py"),
        "utf8",
      ),
    ).toBe("between");
    expect(existsSync(path.join(folders.private, "pm", "screen.py"))).toBe(
      false,
    );
    expect(existsSync(path.join(folders.files, "thesis.md"))).toBe(true);
  });
});

describe("migrateTeamFolder", () => {
  it("moves what an earlier runner wrote to today's names, so that an interrupted team session resumes where it was", () => {
    const seats = path.join(folders.root, "seats");
    const project = path.join(
      folders.agentHome,
      ".claude",
      "projects",
      path.join(seats, "pm").replaceAll(/[^a-zA-Z0-9]/g, "-"),
    );
    put(path.join(project, "agent-session-1.jsonl"), "{}\n");
    put(path.join(seats, "pm", ".keep"), "");
    put(path.join(seats, "records-written.json"), "{}");
    put(
      path.join(seats, `shown-${KEY}.json`),
      JSON.stringify({
        meeting: SESSION,
        seen: { pm: { positions: [1, 2], orders: [], decisions: [] } },
        started: ["pm"],
      }),
    );
    put(
      path.join(seats, `timeline-${KEY}.jsonl`),
      [
        { t: "1", event: "day_open", meeting: SESSION, resumed: false },
        { t: "2", seat: "pm", event: "meeting_start" },
        { t: "3", seat: "analyst-tech", event: "floor", given: true },
        { t: "4", seat: "analyst-tech", event: "floor", shown: true },
      ]
        .map((line) => JSON.stringify(line))
        .join("\n") + "\n",
    );
    put(path.join(folders.root, "records", "meetings", `${KEY}.md`), "# old");
    put(path.join(folders.root, "records", "orders.json"), "{}");
    put(
      path.join(folders.root, "records", "operations", `${KEY}.json`),
      JSON.stringify({
        session: KEY,
        runs: [
          {
            ended: "interrupted",
            durationSeconds: 60,
            members: { pm: { turns: { all: 1, hearing: 0 }, messagesSent: 2 } },
          },
        ],
      }),
    );

    migrateTeamFolder(folders);
    migrateTeamFolder(folders);

    expect(existsSync(seats)).toBe(false);
    expect(existsSync(path.join(folders.root, "records"))).toBe(false);
    expect(existsSync(path.join(folders.agents, "pm", ".keep"))).toBe(true);
    expect(
      existsSync(
        path.join(
          folders.agentHome,
          ".claude",
          "projects",
          path.join(folders.agents, "pm").replaceAll(/[^a-zA-Z0-9]/g, "-"),
          "agent-session-1.jsonl",
        ),
      ),
    ).toBe(true);
    expect(existsSync(path.join(folders.logs, "meetings"))).toBe(false);
    expect(existsSync(path.join(folders.logs, "orders.json"))).toBe(true);
    expect(
      JSON.parse(
        readFileSync(path.join(folders.logs, "metrics", `${KEY}.json`), "utf8"),
      ),
    ).toEqual({
      teamSession: KEY,
      processes: [
        {
          ended: "interrupted",
          durationSeconds: 60,
          agents: {
            pm: { turns: { all: 1, hearing: 0 }, privateMessagesSent: 2 },
          },
        },
      ],
    });

    expect(new DeliveryFile(folders, KEY, SESSION).load()).toEqual(
      new Set(["pm"]),
    );
    expect(
      runnerEventLines(folders, KEY)
        .filter((line) => line !== "")
        .map((line): unknown => JSON.parse(line)),
    ).toContainEqual(
      expect.objectContaining({ agent: "analyst-tech", event: "called_on" }),
    );
  });
});
