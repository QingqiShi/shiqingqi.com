import { BASE_URL } from "#src/constants.ts";

/** The page on which a signed-in person approves a key. */
export function approvalUrl(requestId: string): string {
  return `${BASE_URL}/connect/${requestId}`;
}
