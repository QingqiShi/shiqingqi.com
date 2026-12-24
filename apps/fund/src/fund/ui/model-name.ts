const MODEL_ID = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/;

/** A Claude model's name as people write it, from its id: `claude-opus-5-6` is Opus 5.6. Any other id stays as it is. */
export function modelName(id: string): string {
  const match = MODEL_ID.exec(id);
  if (match === null) return id;
  const [, family, major, minor] = match;
  const name = `${family.charAt(0).toUpperCase()}${family.slice(1)} ${major}`;
  return minor ? `${name}.${minor}` : name;
}
