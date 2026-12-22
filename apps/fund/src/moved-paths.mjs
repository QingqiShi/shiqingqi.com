const MOVED = [
  ["/portfolio", "/"],
  ["/cases", "/research"],
  ["/cases/:symbol", "/stocks/:symbol"],
  ["/thesis", "/research"],
  ["/thesis/views/:name", "/research/views/:name"],
  ["/journal", "/manager"],
  ["/journal/:teamSessionId", "/manager/sessions/:teamSessionId"],
  ["/risk", "/account/limits"],
  ["/risk/policy", "/account/limits/policy"],
];

/** The redirects from the addresses that pages had before, in each locale. */
export const movedPaths = MOVED.flatMap(([from, to]) => [
  { source: from, destination: to, permanent: true },
  {
    source: `/:locale(en|zh)${from}`,
    destination: `/:locale${to === "/" ? "" : to}`,
    permanent: true,
  },
]);
