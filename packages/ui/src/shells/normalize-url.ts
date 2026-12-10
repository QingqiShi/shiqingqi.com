/**
 * The URL without its fragment and with its query params sorted, so that two
 * URLs can be compared.
 *
 * @internal
 */
export function normalizeUrl(href: string) {
  const url = new URL(href, window.location.href);
  url.hash = "";
  url.searchParams.sort();
  return url.href;
}
