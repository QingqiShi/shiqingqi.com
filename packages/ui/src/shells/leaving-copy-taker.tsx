"use client";

import { Component, type RefObject } from "react";

const CURRENT_PAGE_NODE =
  ':scope > * > [data-split-view-column="content"] > [data-split-view-pages] > [data-split-view-page="current"] [data-split-view-node]';

/**
 * The DOM of a page that leaves, keyed by the page.
 *
 * @internal
 */
export interface LeavingCopy {
  key: string;
  nodes: DocumentFragment;
  /** The scroll position of the page's column. */
  top: number;
  /** The scroll position of the page, when it scrolled the content of another view. */
  pageTop?: number;
}

/**
 * A copy of the children of `node`, without the attributes that find an
 * element (`id`, `name`, `for`), so that nothing can reach the copy by them.
 * The copy goes inside a page that is `inert` and hidden from assistive
 * technology.
 */
function copyOf(node: Element) {
  const copy = node.cloneNode(true);
  const nodes = document.createDocumentFragment();
  nodes.append(...copy.childNodes);
  for (const element of nodes.querySelectorAll(
    "[id], [name], [for], [data-split-view-link]",
  )) {
    element.removeAttribute("id");
    element.removeAttribute("name");
    element.removeAttribute("for");
    element.removeAttribute("data-split-view-link");
  }
  return nodes;
}

interface LeavingCopyTakerProps {
  view: HTMLElement | null;
  pageKey: string;
  /** The page to copy when it leaves. Other pages need no copy. */
  copyKey: string | null;
  copyRef: RefObject<LeavingCopy | null>;
}

/**
 * The router gives one element for the content of every URL, and that element
 * renders the segment of the current URL. So a page that leaves cannot show its
 * old content from React. This component copies the DOM of that page in the
 * commit that removes it. Only `getSnapshotBeforeUpdate` runs before React
 * changes the DOM, and no hook does, so this is a class.
 *
 * @internal
 */
export class LeavingCopyTaker extends Component<LeavingCopyTakerProps> {
  override getSnapshotBeforeUpdate(previous: LeavingCopyTakerProps) {
    const { view, pageKey, copyKey, copyRef } = this.props;
    if (previous.pageKey !== pageKey) {
      const shown =
        copyKey === previous.pageKey
          ? view?.querySelector(CURRENT_PAGE_NODE)
          : null;
      copyRef.current =
        shown == null
          ? null
          : {
              key: previous.pageKey,
              nodes: copyOf(shown),
              top:
                shown.closest("[data-split-view-page]")?.firstElementChild
                  ?.scrollTop ?? 0,
            };
    }
    return null;
  }
  // React warns when a component returns a snapshot but has no `componentDidUpdate`.
  override componentDidUpdate() {}
  override render() {
    return null;
  }
}
