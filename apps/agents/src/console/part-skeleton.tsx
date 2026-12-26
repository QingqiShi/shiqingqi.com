import { Skeleton } from "@tuja/ui/components/skeleton";
import { stack } from "@tuja/ui/primitives/stack.stylex";

/** The placeholder of a page of the console while it loads. */
export function PartSkeleton() {
  return (
    <div css={stack.group} aria-busy>
      <Skeleton width="9rem" height="2rem" />
      <Skeleton width="100%" height="14rem" />
    </div>
  );
}
