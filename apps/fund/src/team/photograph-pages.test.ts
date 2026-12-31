import { createServer, type RequestListener } from "node:http";
import { afterEach, expect, it } from "vitest";
import { photographPages } from "./photograph-pages.ts";

const servers: ReturnType<typeof createServer>[] = [];

async function listen(answer: RequestListener): Promise<string> {
  const server = createServer(answer);
  servers.push(server);
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("The server has no port.");
  }
  return `127.0.0.1:${String(address.port)}`;
}

afterEach(() => {
  for (const server of servers.splice(0)) server.close();
});

it("reaches no server but the fund's own, and shows the runner secret only to its pages", async () => {
  const elsewhere: string[] = [];
  const foreign = await listen((request, response) => {
    elsewhere.push(request.url ?? "");
    response.end();
  });
  const withSecret: string[] = [];
  const own = await listen((request, response) => {
    if (request.headers.authorization === "Bearer made-up") {
      withSecret.push(request.url ?? "");
    }
    if (request.url === "/redirect") {
      response.writeHead(302, { Location: `http://${foreign}/redirected` });
    } else if (request.url === "/page") {
      response.setHeader("Content-Type", "text/html");
      response.write(
        `<!doctype html><meta name="viewport" content="width=device-width"><img src="http://${foreign}/image"><img src="/redirect"><img src="/own.png"><script>new WebSocket("ws://${foreign}/socket")</script>`,
      );
    }
    response.end();
  });
  const access = { baseUrl: `http://${own}`, authorization: "Bearer made-up" };

  const [page] = await photographPages(access, [{ path: "/page" }]);
  expect(page.pictures).toHaveLength(1);
  await expect(
    photographPages(access, [{ path: "/redirect" }]),
  ).rejects.toThrow();

  expect(elsewhere).toEqual([]);
  expect(withSecret).toEqual(["/page", "/redirect"]);
}, 60_000);

it("photographs the first part of a page that is longer than Chrome can photograph", async () => {
  const own = await listen((_, response) => {
    response.setHeader("Content-Type", "text/html");
    response.end(
      `<!doctype html><meta name="viewport" content="width=device-width"><body style="margin:0"><div style="height:19920px"></div>`,
    );
  });

  const [page] = await photographPages(
    { baseUrl: `http://${own}`, authorization: "Bearer made-up" },
    [{ path: "/page" }],
  );

  expect(page).toMatchObject({ screens: 30, cut: true });
  expect(page.pictures).toHaveLength(3);
}, 60_000);
