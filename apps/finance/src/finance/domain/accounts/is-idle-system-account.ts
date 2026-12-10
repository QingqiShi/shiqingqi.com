/** The In transit account when nothing is in transit. The balance sheet and Reports leave it out. */
export function isIdleSystemAccount(
  account: { isSystem: boolean },
  balance: number,
): boolean {
  return account.isSystem && balance === 0;
}
