import * as stylex from "@stylexjs/stylex";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import { mapBox } from "./map-box.stylex.ts";

/** A Google Maps embed that loads when it comes near the screen. */
export function MapEmbed({ src, title }: { src: string; title: string }) {
  return (
    <iframe
      src={src}
      title={title}
      loading="lazy"
      referrerPolicy="no-referrer-when-downgrade"
      allowFullScreen
      css={[mapBox.base, styles.frame, corner.radius_3]}
    />
  );
}

const styles = stylex.create({
  frame: {
    display: "block",
    borderWidth: 0,
  },
});
