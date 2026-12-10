import type { AccountRow } from "../sync/row-schemas.ts";

/**
 * The account's owner and institution, to tell it apart from accounts with
 * the same name. A part that is empty or already in the name is left out.
 */
export function accountQualifiers(
  account: Pick<AccountRow, "name" | "institution">,
  ownerName: string | null,
): string[] {
  const lowerName = account.name.trim().toLocaleLowerCase();
  return [ownerName ?? "", account.institution]
    .map((part) => part.trim())
    .filter(
      (part) => part !== "" && !lowerName.includes(part.toLocaleLowerCase()),
    );
}

/**
 * The owner and institution, to tell apart accounts with the same name (two
 * "Savings" accounts, say): `Alex · Example Bank`. Empty when neither is set.
 */
export function accountDetailLine(
  account: Pick<AccountRow, "name" | "institution">,
  ownerName: string | null,
): string {
  return accountQualifiers(account, ownerName).join(" · ");
}
