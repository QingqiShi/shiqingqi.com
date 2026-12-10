/**
 * Copy `text` to the system clipboard. It tries `navigator.clipboard` first.
 * Where that is undefined or throws (HTTP pages, file://, in-app webviews), it
 * copies through a hidden textarea and `document.execCommand("copy")`, which
 * is deprecated but the only way that works there. It returns whether the copy
 * worked, so a caller does not need to catch an error.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  // `navigator.clipboard` is typed as always defined in lib.dom, but it can
  // be missing at runtime on HTTP origins or in restricted webviews. The
  // try/catch covers both a missing API and a rejected promise.
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Fall through to the legacy path below.
  }
  if (typeof document === "undefined") return false;
  // Focusing the textarea takes focus from the element that had it, and
  // removing the textarea would leave focus on <body>. A button would not
  // notice, but a keyboard handler on the element that had focus would stop
  // receiving keys after the first fallback copy. So focus goes back at the end.
  const previouslyFocused = document.activeElement;
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  textarea.style.pointerEvents = "none";
  document.body.appendChild(textarea);
  // Focus, select and exec share one try, so a throw at any step (such as
  // `select()` in restricted webviews) still reaches the finally block, which
  // removes the textarea.
  let ok = false;
  try {
    textarea.focus();
    textarea.select();
    ok = document.execCommand("copy");
  } catch {
    // ok stays false; the textarea is still removed in the finally block.
  } finally {
    document.body.removeChild(textarea);
    if (previouslyFocused instanceof HTMLElement) {
      previouslyFocused.focus();
    }
  }
  return ok;
}
