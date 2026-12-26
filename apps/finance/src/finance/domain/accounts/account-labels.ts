interface NamedAccount {
  id: string;
  name: string;
  institution: string;
  ownerMemberId: string | null;
  isSystem: boolean;
  deletedAt?: string | null;
}

/** Accounts with the same key have the same name to a reader. */
export function accountNameKey(name: string) {
  return name.trim().toLowerCase();
}

/** Each account's name, by id. When another account has the same name, it adds the institution or the owner, and both only when neither is enough. */
export function accountLabels(
  accounts: Iterable<NamedAccount>,
  members: ReadonlyMap<string, { name: string }>,
): ReadonlyMap<string, string> {
  const all = [...accounts];
  const keyOf = (account: NamedAccount) => accountNameKey(account.name);
  const byName = Map.groupBy(
    all.filter((account) => !account.deletedAt && !account.isSystem),
    keyOf,
  );
  const labels = new Map<string, string>();
  for (const account of all) {
    const sameName = account.isSystem ? [] : (byName.get(keyOf(account)) ?? []);
    if (sameName.length <= 1) {
      labels.set(account.id, account.name);
      continue;
    }
    const owner = account.ownerMemberId
      ? members.get(account.ownerMemberId)?.name
      : undefined;
    const institution = account.institution.trim();
    const others = sameName.filter((other) => other.id !== account.id);
    const institutionTells = others.every(
      (other) => other.institution.trim() !== institution,
    );
    const ownerTells = others.every(
      (other) => other.ownerMemberId !== account.ownerMemberId,
    );
    const nameHoldsInstitution = account.name
      .toLocaleLowerCase()
      .includes(institution.toLocaleLowerCase());
    const parts = [account.name];
    if (institution !== "" && institutionTells) {
      parts.push(institution);
    } else {
      if (owner) parts.unshift(owner);
      if (institution !== "" && !ownerTells && !nameHoldsInstitution) {
        parts.push(institution);
      }
    }
    labels.set(account.id, parts.join(" · "));
  }
  return labels;
}
