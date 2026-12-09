const ADDRESS = /[^\s<>()]+@[^\s<>()]+/;

/**
 * `text` with every secret of the host program taken out: the runner
 * secret, the Claude token, and the identity the program gives the SEC,
 * whole and its address alone.
 */
export function withoutSecrets(
  text: string,
  secrets: readonly string[],
): string {
  return secrets
    .flatMap((secret) => {
      const address = ADDRESS.exec(secret)?.[0];
      return address === undefined || address === secret
        ? [secret]
        : [secret, address];
    })
    .filter((part) => part !== "")
    .toSorted((a, b) => b.length - a.length)
    .reduce((rest, part) => rest.split(part).join("…"), text);
}
