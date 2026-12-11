/** True when two etags name the same version, whether or not they are quoted. */
export function sameEtag(a: string, b: string): boolean {
  const bare = (etag: string) => etag.replace(/^W\//, "").replace(/"/g, "");
  return bare(a) === bare(b);
}
