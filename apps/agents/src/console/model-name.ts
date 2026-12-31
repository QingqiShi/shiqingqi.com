/** The name of a model, such as "Sonnet 5.6" for `claude-sonnet-5-6`. The id of a model from another company stays as it is. */
export function modelName(model: string): string {
  const [family, ...version] = model.replace(/^claude-/, "").split("-");
  if (!model.startsWith("claude-") && version.length > 0) return model;
  const name = family.charAt(0).toUpperCase() + family.slice(1);
  return version.length === 0 ? name : `${name} ${version.join(".")}`;
}
