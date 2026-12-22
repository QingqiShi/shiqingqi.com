/** A key that an agent chose, such as `ai-capex-downturn`, as words to read: "AI capex downturn". */
export function keyWords(key: string): string {
  const words = key
    .replaceAll(/[-_]+/g, " ")
    .replaceAll(/\bai\b/gi, "AI")
    .trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
