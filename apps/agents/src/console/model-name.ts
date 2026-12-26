/** The name of a model, such as "Sonnet 5.6" for `claude-sonnet-5-6`. */
export function modelName(model: string): string {
  const [family, ...version] = model.replace(/^claude-/, "").split("-");
  const name = family.charAt(0).toUpperCase() + family.slice(1);
  return version.length === 0 ? name : `${name} ${version.join(".")}`;
}
