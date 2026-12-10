/** A group of Finance routes that share one rate limit. */
export type FinanceRateLimitBucket =
  | "auth"
  | "verify-email"
  | "recovery-email-ip"
  | "recovery-email-address"
  | "sign-up-ip"
  | "sign-up-address"
  | "bank-sync"
  | "ai-suggest"
  | "ai-quick-add"
  | "ai-instruction-change"
  | "report-regenerate";

export interface FinanceRateLimitResult {
  success: boolean;
  /** Unix-ms timestamp when the limit resets. */
  reset: number;
}

export type LimitFinanceRequest = (
  bucket: FinanceRateLimitBucket,
  identifier: string,
) => Promise<FinanceRateLimitResult>;

/** Takes one request back out of the count that `bucket` keeps for `identifier`. */
export type RefundFinanceRequest = (
  bucket: FinanceRateLimitBucket,
  identifier: string,
) => Promise<void>;
