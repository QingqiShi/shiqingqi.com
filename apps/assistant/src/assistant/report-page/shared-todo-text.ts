import { oneLineText } from "../report/one-line-text.ts";
import { todoLimits } from "../report/todo-limits.ts";

type QueryValue = string | string[] | undefined;

function firstValue(value: QueryValue) {
  return oneLineText(Array.isArray(value) ? (value[0] ?? "") : (value ?? ""));
}

/**
 * Builds the quick-add text from what another app shared through the Web Share
 * Target: title, text and link, each once, on one line and no longer than a
 * title can be. When it is too long, the end of the text is cut and the link
 * stays.
 */
export function sharedTodoText(shared: {
  title: QueryValue;
  text: QueryValue;
  url: QueryValue;
}): string {
  const title = firstValue(shared.title);
  const text = firstValue(shared.text);
  const url = firstValue(shared.url);
  const words = text.includes(title)
    ? text
    : title.includes(text)
      ? title
      : `${title} ${text}`;
  const link = words.includes(url) ? "" : url;
  const room = todoLimits.titleChars - (link === "" ? 0 : link.length + 1);
  if (room <= 0) return link.slice(0, todoLimits.titleChars);
  return [words.slice(0, room).trimEnd(), link].filter(Boolean).join(" ");
}
