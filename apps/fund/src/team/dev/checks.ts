/** The marker at the start of a scripted text, such as `[m-pm-1]`. */
export function markerOf(text: string): string | undefined {
  return /^\[([a-z0-9-]+)\]/.exec(text)?.[1];
}

/** True when `text` lists an order for `symbol`, in the formats that `plainText` writes for a list or a table of orders. */
export function namesOrderOf(text: string, symbol: string): boolean {
  return (
    new RegExp(`^\\s*-? ?symbol: ${symbol}$`, "m").test(text) ||
    text.includes(`| ${symbol} |`)
  );
}

export function count(text: string, part: string): number {
  return text.split(part).length - 1;
}

/** Prints each check of a dev script, and counts the ones that fail. */
export class Checks {
  failures = 0;

  check(name: string, holds: boolean, detail = ""): void {
    if (!holds) this.failures += 1;
    console.log(
      `${holds ? "ok  " : "FAIL"}  ${name}${detail ? `: ${detail}` : ""}`,
    );
  }
}

/** The same checks, with `prefix` in front of each name. */
export function labelled(checks: Checks, prefix: string): Checks {
  return {
    get failures() {
      return checks.failures;
    },
    check: (name, holds, detail) => {
      checks.check(`${prefix} ${name}`, holds, detail);
    },
  };
}
