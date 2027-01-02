/**
 * Appends `params` to the URL as query string entries. It takes `unknown`
 * instead of the caller's generic `Parameters<T>[0]`. Inside a generic
 * function, that type resolves to the constraint's `never`, which
 * no-unsafe-never refuses to pass as any concrete type.
 */
function appendSearchParams(url: URL, params: unknown) {
  if (typeof params !== "object" || params === null) return;
  for (const [key, value] of Object.entries(params)) {
    if (value == null) continue;

    if (Array.isArray(value)) {
      for (const item of value) {
        url.searchParams.append(key, String(item));
      }
    } else if (
      typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "boolean"
    ) {
      url.searchParams.set(key, String(value));
    }
  }
}

/**
 * Calls a route handler that was mapped from a server function, with that
 * function's parameter and return types.
 */
export async function apiRequestWrapper<
  // `never` instead of `any`, so that server functions with required
  // parameters satisfy the constraint. Function parameters are contravariant,
  // and `never` is assignable to every parameter type.
  T extends (params: never) => Promise<unknown>,
>(
  apiRoute: `/api/${string}`,
  params: Parameters<T>[0],
): Promise<Awaited<ReturnType<T>>> {
  if (typeof window === "undefined") {
    throw new Error("apiRequestWrapper called during SSR - missing prefetch");
  }
  const baseUrl = window.location.origin;
  const url = new URL(`${baseUrl}${apiRoute}`);
  appendSearchParams(url, params);
  const response = await fetch(url.toString(), {
    // The browser uses a response it has cached, even a stale one.
    cache: "force-cache",
  });
  if (!response.ok) {
    let errorMessage = response.statusText;
    try {
      const errorData: unknown = await response.json();
      errorMessage = `${response.statusText}: ${JSON.stringify(errorData)}`;
    } catch {
      // Response body is not valid JSON
    }
    throw new Error(errorMessage);
  }
  // Allowed by the JSON-parse carve-out in eslint.config.mjs — a trust boundary the type system can't check.
  return response.json() as Awaited<ReturnType<T>>;
}
