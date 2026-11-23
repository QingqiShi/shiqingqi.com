/** The page of a file of the team, each part of its path encoded. */
export function filePagePath(path: string): string {
  return `/files/${path.split("/").map(encodeURIComponent).join("/")}`;
}
