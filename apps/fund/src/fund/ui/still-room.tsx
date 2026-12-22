import * as stylex from "@stylexjs/stylex";
import type { ReactNode } from "react";
import type { Box } from "./over-box.ts";
import { ROOM_WIDTH, RoomBackdrop } from "./room-backdrop.tsx";

/** The room of `StillOffice`. It ends under the legs of the desk, because the manager's name is not drawn. */
export const STILL_ROOM: Box = { x: 0, y: 0, width: ROOM_WIDTH, height: 172 };

const styles = stylex.create({
  frame: (aspectRatio: string) => ({ position: "relative", aspectRatio }),
});

/** The room of `StillOffice` with nothing in it but `children`: it also holds the drawing's place while that loads. */
export function StillRoom({ children }: { children?: ReactNode }) {
  return (
    <div
      css={styles.frame(
        `${String(STILL_ROOM.width)} / ${String(STILL_ROOM.height)}`,
      )}
    >
      <RoomBackdrop kind="office" height={STILL_ROOM.height} />
      {children}
    </div>
  );
}
