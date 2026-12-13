import { TeamText } from "#src/translation/team-text.tsx";

/** A view's title, or its key for a version written before views had titles. */
export function ViewTitle({
  name,
  title,
}: {
  name: string;
  title: string | null | undefined;
}) {
  return title == null ? name : <TeamText>{title}</TeamText>;
}
