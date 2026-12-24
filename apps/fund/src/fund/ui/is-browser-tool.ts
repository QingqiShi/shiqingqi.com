/** Whether an agent's tool is one of its browser's, which Playwright MCP names. */
export function isBrowserTool(tool: string): boolean {
  return tool.startsWith("browser_");
}
