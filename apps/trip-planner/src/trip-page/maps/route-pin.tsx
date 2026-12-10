import * as stylex from "@stylexjs/stylex";
import { gray } from "@tuja/ui/palette/gray.stylex";
import { a11y } from "@tuja/ui/primitives/a11y.stylex";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import { typeRole } from "@tuja/ui/primitives/type.stylex";
import { border, shadow } from "@tuja/ui/tokens.stylex";
import { TripText } from "#src/trip-page/trip-text.tsx";

/** A stop of a route on the map: a white chip with its number, in the look of `MapPinButton`. */
export function RoutePin({ name, label }: { name: string; label: string }) {
  return (
    <div css={[typeRole.label, corner.radius_round, styles.pin]}>
      <span aria-hidden>{label}</span>
      <span css={a11y.srOnly}>
        <TripText>{name}</TripText>
      </span>
    </div>
  );
}

const styles = stylex.create({
  pin: {
    position: "absolute",
    insetBlockStart: 0,
    insetInlineStart: 0,
    translate: "-50% -50%",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    inlineSize: "1.5rem",
    blockSize: "1.5rem",
    color: gray._5,
    backgroundColor: gray._100,
    borderStyle: "solid",
    borderWidth: border.size_1,
    borderColor: gray._80,
    boxShadow: shadow._2,
  },
});
