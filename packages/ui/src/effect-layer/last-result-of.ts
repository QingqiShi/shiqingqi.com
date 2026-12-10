/**
 * Wraps `compute` so that it runs again only when an argument differs from
 * the last call, and otherwise returns the last result.
 *
 * @internal
 */
export function lastResultOf<Args extends readonly unknown[], Result>(
  compute: (...args: Args) => Result,
) {
  let last: { args: Args; result: Result } | null = null;
  return (...args: Args) => {
    if (last === null || args.some((arg, index) => arg !== last?.args[index])) {
      last = { args, result: compute(...args) };
    }
    return last.result;
  };
}
