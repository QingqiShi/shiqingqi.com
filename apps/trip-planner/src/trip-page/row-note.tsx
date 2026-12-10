import { Text } from "@tuja/ui/components/text";
import { TripText } from "#src/trip-page/trip-text.tsx";

/**
 * A note of the trip under a `ListRow`, for its `below`: a note can run to
 * a few sentences, and there it takes the width of the row instead of the
 * column of the name that the row's buttons narrow on a phone.
 */
export function RowNote({ children }: { children: string }) {
  return (
    <Text look="bodySmall" tone="muted">
      <TripText>{children}</TripText>
    </Text>
  );
}
