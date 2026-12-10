import { asc } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { agents, messageLogEntries, teamSessions } from "../fund-schema.ts";
import { runnerRequests } from "../runner/runner-requests-schema.ts";
import { runnerEvents } from "../runner-events/runner-events-schema.ts";

const BEFORE = "0010_trade_log_entries";
const SESSION = "00000000-0000-4000-8000-000000000001";
const PROCESS_STARTED_AT = "2026-12-04T13:00:00Z";

const BEFORE_THE_RENAME = `
insert into seats (id, role, name) values ('pm', 'pm', 'Portfolio Manager'), ('analyst-tech', 'analyst', 'Tech');
insert into meetings (id, date, status, usage) values ('${SESSION}', '2026-12-04', 'closed', '{"sessions": 3, "seatsUsed": ["pm"]}');
insert into record_entries (meeting_id, position, seat, kind, to_seats, body) values
  ('${SESSION}', 1, 'platform', 'opened', '{}', 'Work began.'),
  ('${SESSION}', 2, 'pm', 'message', '{analyst-tech}', '(no message)'),
  ('${SESSION}', 3, 'pm', 'message', '{analyst-tech}', 'Look at the chips.'),
  ('${SESSION}', 4, 'pm', 'said', '{}', 'We begin.');
insert into timeline_events (meeting_id, run, line, at, seat, event, fields) values
  ('${SESSION}', '${PROCESS_STARTED_AT}', 0, '${PROCESS_STARTED_AT}', null, 'day_open', '{"meeting": "${SESSION}", "resumed": false}'),
  ('${SESSION}', '${PROCESS_STARTED_AT}', 1, '${PROCESS_STARTED_AT}', 'pm', 'hired', '{"seat": "analyst-tech"}'),
  ('${SESSION}', '${PROCESS_STARTED_AT}', 2, '${PROCESS_STARTED_AT}', 'pm', 'tool', '{"name": "send_message"}'),
  ('${SESSION}', '${PROCESS_STARTED_AT}', 3, '${PROCESS_STARTED_AT}', 'pm', 'entry', '{"position": 3, "kind": "message", "to": ["analyst-tech"]}'),
  ('${SESSION}', '${PROCESS_STARTED_AT}', 4, '${PROCESS_STARTED_AT}', 'analyst-tech', 'floor', '{"shown": true}'),
  ('${SESSION}', '${PROCESS_STARTED_AT}', 5, '${PROCESS_STARTED_AT}', 'analyst-tech', 'seat_down', '{"turn": "t1"}');
insert into runner_requests (id, tool, status, body) values ('00000000-0000-4000-8000-000000000002', 'open_meeting', 200, '{}');
`;

/** The names of the constraints and indexes of the tables, which a fresh database and a renamed one must share. */
async function namesOf(db: TestDb): Promise<string[]> {
  const { rows } = await db.pool.query<{ name: string }>(`
    select conrelid::regclass::text || ' ' || conname as name from pg_constraint where connamespace = 'public'::regnamespace
    union all
    select tablename || ' ' || indexname from pg_indexes where schemaname = 'public'
    order by name`);
  return rows.map((row) => row.name);
}

describe("the migration that renames seats, meetings, the record and the timeline", () => {
  let db: TestDb;
  let fresh: TestDb;
  beforeAll(async () => {
    [db, fresh] = await Promise.all([
      createTestDb({
        before: {
          through: BEFORE,
          seed: async (client) => {
            await client.exec(BEFORE_THE_RENAME);
          },
        },
      }),
      createTestDb(),
    ]);
  });
  afterAll(async () => {
    await Promise.all([db.close(), fresh.close()]);
  });

  it("leaves the database with the tables, columns, constraints and indexes of a new one", async () => {
    expect(await namesOf(db)).toEqual(await namesOf(fresh));
  });

  it("keeps every row, and gives the stored names their new spelling", async () => {
    expect(await db.select({ id: agents.id }).from(agents)).toHaveLength(2);
    const [session] = await db.select().from(teamSessions);
    expect(session.usage).toEqual({ sessions: 3, agentsUsed: ["pm"] });
    expect(
      await db
        .select({
          agent: messageLogEntries.agent,
          kind: messageLogEntries.kind,
          toAgents: messageLogEntries.toAgents,
          body: messageLogEntries.body,
        })
        .from(messageLogEntries)
        .orderBy(asc(messageLogEntries.position)),
    ).toEqual([
      { agent: "server", kind: "opened", toAgents: [], body: "Work began." },
      {
        agent: "pm",
        kind: "private_message",
        toAgents: ["analyst-tech"],
        body: "(no private message)",
      },
      {
        agent: "pm",
        kind: "private_message",
        toAgents: ["analyst-tech"],
        body: "Look at the chips.",
      },
      { agent: "pm", kind: "said", toAgents: [], body: "We begin." },
    ]);
    expect(
      await db
        .select({ event: runnerEvents.event, fields: runnerEvents.fields })
        .from(runnerEvents)
        .orderBy(asc(runnerEvents.line)),
    ).toEqual([
      { event: "day_open", fields: { teamSession: SESSION, resumed: false } },
      { event: "hired", fields: { agent: "analyst-tech" } },
      { event: "tool", fields: { name: "send_private_message" } },
      {
        event: "entry",
        fields: { position: 3, kind: "private_message", to: ["analyst-tech"] },
      },
      { event: "called_on", fields: { delivered: true } },
      { event: "agent_unavailable", fields: { turn: "t1" } },
    ]);
    expect(
      await db.select({ tool: runnerRequests.tool }).from(runnerRequests),
    ).toEqual([{ tool: "open_team_session" }]);
  });
});
