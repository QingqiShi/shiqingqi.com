/** The page path of a team file, with each segment of the file's path URL-encoded. */
export function filePagePath(path: string): string {
  return `/files/${path.split("/").map(encodeURIComponent).join("/")}`;
}
