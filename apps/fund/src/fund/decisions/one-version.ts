import { ServerError } from "../server-error.ts";

/** Refuses a call that gives a version and not what it is a version of. */
export function requireNoVersion(
  version: number | undefined,
  missing: "symbol" | "name",
): void {
  if (version === undefined) return;
  throw new ServerError(
    400,
    `version_without_${missing}`,
    `version needs ${missing}: it picks one version of what ${missing} gives.`,
  );
}

/**
 * The version that a read asks for out of `versions`, newest first. Without
 * `asked` it is the current one, and every earlier version comes as a line.
 */
export function oneVersion<T extends { version: number }, Line>(
  versions: readonly T[],
  asked: number | undefined,
  {
    code,
    noun,
    line,
  }: { code: string; noun: string; line: (version: T) => Line },
): { chosen: T; earlierVersions?: Line[] } {
  const current = versions.at(0);
  if (current === undefined) {
    throw new ServerError(404, code, `There is no ${noun}.`);
  }
  if (asked === undefined) {
    return { chosen: current, earlierVersions: versions.slice(1).map(line) };
  }
  const chosen = versions.find(({ version }) => version === asked);
  if (chosen === undefined) {
    throw new ServerError(
      404,
      `${code}_version`,
      `There is no version ${String(asked)} of the ${noun}. The newest is version ${String(current.version)}.`,
    );
  }
  return { chosen };
}
