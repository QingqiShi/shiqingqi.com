/** Candidate two-character abbreviations of one name, the most natural first. */
function candidatesOf(name: string): string[] {
  const words = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => Array.from(word));
  if (words.length === 0) return [];
  const first = words[0];
  const last = words[words.length - 1];
  const candidates: string[] = [];
  if (words.length > 1) {
    candidates.push(first[0] + last[0]);
    for (const word of words.slice(1, -1)) candidates.push(first[0] + word[0]);
    for (const letter of last.slice(1)) candidates.push(first[0] + letter);
  } else {
    candidates.push(first[0]);
  }
  for (const letter of first.slice(1)) candidates.push(first[0] + letter);
  return candidates.map((candidate) => candidate.toLocaleUpperCase());
}

/**
 * Up to two characters for each name, chosen to tell the names apart where
 * possible: the first letters of the first and last word, as in a monogram,
 * or other letters of the name where two names would share those. A name
 * that cannot be told apart that way gets a number. The result is in the
 * order of `names`.
 */
export function accountInitials(names: readonly string[]): string[] {
  const taken = new Set<string>();
  return names.map((name) => {
    const candidates = candidatesOf(name);
    const free = candidates.find((candidate) => !taken.has(candidate));
    if (free !== undefined) {
      taken.add(free);
      return free;
    }
    const stem = candidates.at(0)?.slice(0, 1) ?? "";
    let number = 2;
    while (taken.has(`${stem}${String(number)}`)) number++;
    const numbered = `${stem}${String(number)}`;
    taken.add(numbered);
    return numbered;
  });
}
