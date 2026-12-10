import { SkeletonRows } from "./skeleton-rows.tsx";

/** The loading skeleton of the trip list. */
export function TripsSkeleton() {
  return (
    <div aria-busy>
      <SkeletonRows rows={3} />
    </div>
  );
}
