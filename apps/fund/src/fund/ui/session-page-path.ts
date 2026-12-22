/** The path of a team session's page, or of its room, without the locale. */
export function sessionPagePath(id: string, part?: "room"): string {
  const page = `/manager/sessions/${id}`;
  return part === undefined ? page : `${page}/${part}`;
}
