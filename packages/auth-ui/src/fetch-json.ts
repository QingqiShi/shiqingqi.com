import { ApiError } from "./api-error.ts";

/**
 * Sends a same-origin JSON request to a route of the app. When the response is
 * not ok, it throws an `ApiError`. The error has the body's `error` code (or
 * `request_failed` when the body has none), the parsed body, and the wait
 * that a 429 asks for.
 */
export async function fetchJson(
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("Content-Type", "application/json");
  const response = await fetch(path, {
    ...init,
    headers,
    credentials: "same-origin",
  });
  if (!response.ok) {
    const data: unknown = await response.json().catch(() => null);
    const code =
      typeof data === "object" &&
      data !== null &&
      "error" in data &&
      typeof data.error === "string"
        ? data.error
        : "request_failed";
    throw new ApiError(
      code,
      response.status,
      data,
      retryAfterSecondsOf(response),
    );
  }
  return response;
}

function retryAfterSecondsOf(response: Response): number | null {
  const seconds = Number(response.headers.get("Retry-After"));
  return Number.isInteger(seconds) && seconds > 0 ? seconds : null;
}

/** Sends a same-origin JSON POST, and returns the parsed answer. It throws as `fetchJson` does. */
export async function postJson<T = unknown>(
  path: string,
  body: unknown = {},
): Promise<T> {
  const response = await fetchJson(path, {
    method: "POST",
    body: JSON.stringify(body),
  });
  return (await response.json()) as T;
}
