import type { ReactNode } from "react";

/**
 * Fills a template such as "Moved {mail} to {to}" with parts. Each part is
 * wrapped in `<bdi>`, which isolates its text direction, because a mail header
 * can hold text that runs in the opposite direction.
 */
export function fillTemplate(
  template: string,
  parts: Record<string, ReactNode>,
) {
  return template.split(/(\{\w+\})/).map((piece, index) => {
    const name = /^\{(\w+)\}$/.exec(piece)?.[1];
    return name && name in parts ? <bdi key={index}>{parts[name]}</bdi> : piece;
  });
}
