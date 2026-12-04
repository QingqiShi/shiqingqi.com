import { afterEach, expect, it, vi } from "vitest";
import { tsdavConnector } from "./tsdav-connector.ts";

const ACCOUNT_HOST = "https://p42-caldav.icloud.com:443";

function multistatus(...responses: [href: string, props: string][]) {
  const body = responses
    .map(
      ([href, props]) =>
        `<d:response><d:href>${href}</d:href><d:propstat><d:prop>${props}</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`,
    )
    .join("");
  return new Response(
    `<d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">${body}</d:multistatus>`,
    { status: 207, headers: { "content-type": "application/xml" } },
  );
}

/** iCloud: discovery is on caldav.icloud.com, and the calendars are on the account's own host. */
function icloud(hrefOrigin: string): typeof fetch {
  return (_input, init) => {
    const body = typeof init?.body === "string" ? init.body : "";
    const href = (path: string) => `<d:href>${hrefOrigin}${path}</d:href>`;
    const calendar = (name: string): [string, string] => [
      `${hrefOrigin}/1/calendars/${name}/`,
      `<d:displayname>${name}</d:displayname><d:resourcetype><d:collection/><c:calendar/></d:resourcetype><c:supported-calendar-component-set><c:comp name="VEVENT"/></c:supported-calendar-component-set>`,
    ];
    const answer = () => {
      if (body.includes("current-user-principal")) {
        return multistatus([
          "/",
          "<d:current-user-principal><d:href>/1/principal/</d:href></d:current-user-principal>",
        ]);
      }
      if (body.includes("calendar-home-set")) {
        return multistatus([
          "/1/principal/",
          `<c:calendar-home-set><d:href>${ACCOUNT_HOST}/1/calendars/</d:href></c:calendar-home-set>`,
        ]);
      }
      if (body.includes("schedule-inbox-URL")) {
        return multistatus([
          "/1/principal/",
          `<c:schedule-inbox-URL>${href("/1/calendars/inbox/")}</c:schedule-inbox-URL>`,
        ]);
      }
      if (body.includes("schedule-default-calendar-URL")) {
        return multistatus([
          "/1/calendars/inbox/",
          `<c:schedule-default-calendar-URL>${href("/1/calendars/home/")}</c:schedule-default-calendar-URL>`,
        ]);
      }
      return multistatus(calendar("work"), calendar("home"));
    };
    return Promise.resolve(answer());
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

it.each([
  ["paths", ""],
  ["full addresses", ACCOUNT_HOST],
])(
  "finds the default calendar when iCloud names calendars by %s",
  async (_, hrefOrigin) => {
    vi.stubGlobal("fetch", icloud(hrefOrigin));

    const session = await tsdavConnector({ user: "me", pass: "secret" });
    const calendars = await session.listCalendars();

    expect(
      calendars.map(({ displayName, isDefault }) => [displayName, isDefault]),
    ).toEqual([
      ["work", false],
      ["home", true],
    ]);
  },
);
