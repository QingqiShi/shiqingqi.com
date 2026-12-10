import type { Address } from "postal-mime";
import type { MailAddress } from "#src/assistant/mail/imap/types.ts";

/** Every address in a postal-mime address list, with groups flattened. */
export function mailAddressesOf(list: Address[] | undefined): MailAddress[] {
  return (list ?? []).flatMap((entry) =>
    (entry.group ?? [entry]).map((mailAccount) => ({
      name: mailAccount.name || null,
      address: mailAccount.address || null,
    })),
  );
}
