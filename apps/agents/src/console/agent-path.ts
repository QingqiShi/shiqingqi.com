/** The page of a part of an agent, such as `agentPath("fund-pm", "prompt", "role")`; of the agent itself without `parts`. */
export function agentPath(agentId: string, ...parts: string[]): string {
  return ["/agents", ...[agentId, ...parts].map(encodeURIComponent)].join("/");
}

/** The id of a part in a URL. A key such as `prompt/role` ends in it. */
export function partOfKey(key: string): string {
  return key.slice(key.lastIndexOf("/") + 1);
}
