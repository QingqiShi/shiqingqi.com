"use client";

import { NavigationStack } from "@tuja/ui/components/navigation-stack";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { SkeletonList } from "../shell/skeleton-list.tsx";
import { TodoSearchBoxSkeleton } from "./todo-search-box.tsx";
import { TodosHeader } from "./todos-header.tsx";

/** The to-dos while they load: the page header over a list. */
export function TodosSkeleton({ title }: { title: string }) {
  return (
    <NavigationStack label={title}>
      <div css={stack.group} aria-busy>
        <TodosHeader title={title}>
          <TodoSearchBoxSkeleton />
        </TodosHeader>
        <SkeletonList rows={5} width="60%" />
      </div>
    </NavigationStack>
  );
}
