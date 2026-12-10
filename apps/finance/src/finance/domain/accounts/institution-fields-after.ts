export interface InstitutionDomainFields {
  institutionDomain: string | null;
  guessedInstitutionDomain: string | null;
}

/** The domain whose icon the account shows: the Member's own, else the guess. */
export function institutionDomainOf(account: InstitutionDomainFields) {
  return account.institutionDomain ?? account.guessedInstitutionDomain;
}

/** The fields that change along with `institution`: a new name clears the old guess until the server guesses again. */
export function institutionFieldsAfter(
  existing: { institution: string },
  change: { institution?: string },
): { guessedInstitutionDomain?: null } {
  return change.institution === undefined ||
    change.institution === existing.institution
    ? {}
    : { guessedInstitutionDomain: null };
}
