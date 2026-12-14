import { TeamText } from "#src/translation/team-text.tsx";
import { keyWords } from "./key-words.ts";

/** A view's title, or its key as words for a version written before views had titles. */
export function ViewTitle({
  name,
  title,
}: {
  name: string;
  title: string | null | undefined;
}) {
  return <TeamText>{title ?? keyWords(name)}</TeamText>;
}
