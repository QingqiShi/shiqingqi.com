import { ResearchError } from "./research-error.ts";
import type { SourceProvider } from "./types.ts";

/** The provider's way to the SEC; denies the read when there is no identity to send to the SEC. */
export function requireSec(
  provider: SourceProvider,
): (url: string) => Promise<string> {
  if (!provider.sec) {
    throw new ResearchError(
      "not_configured",
      "Set FUND_SEC_USER_AGENT to use the SEC's EDGAR.",
    );
  }
  return provider.sec;
}
