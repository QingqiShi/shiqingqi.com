/** Whether an agent's tool call used its browser. Earlier sessions have a tool for each action of the browser, such as `browser_navigate`. */
export function isBrowserTool(tool: string): boolean {
  return tool === "browser" || tool.startsWith("browser_");
}
