"use client";

import * as stylex from "@stylexjs/stylex";
import { color } from "@tuja/ui/color.stylex";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import type {
  ReasoningStep,
  WeakestPoint,
} from "../decisions/decisions-schema.ts";
import type { MapLayout } from "./lay-out-map.ts";
import { isWeakestStep } from "./links-of-step.ts";
import { cellPlace, markFill } from "./map-cell.stylex.ts";
import { MapGrid } from "./map-grid.tsx";
import { SMALL_MAP_SCALE } from "./small-map-scale.ts";

const styles = stylex.create({
  cell: { boxSizing: "border-box", blockSize: "1.375rem" },
  conclusion: { backgroundColor: color.primary },
});

/** What a small map shows of a view's reasoning. */
export interface SmallMapData {
  /** The layout at `SMALL_MAP_SCALE`. */
  layout: MapLayout;
  pushes: Record<string, ReasoningStep["push"]>;
  weakest: Pick<WeakestPoint, "from" | "step">;
}

/** The map of a view as a picture: its steps and links without words. */
export function SmallMap({ layout, pushes, weakest }: SmallMapData) {
  return (
    <div aria-hidden>
      <MapGrid layout={layout} weakest={weakest} scale={SMALL_MAP_SCALE}>
        {layout.rows.flatMap((ids, rowIndex) =>
          ids.map((id, column) =>
            id === null ? null : (
              <div
                key={id}
                css={[
                  corner.radius_2,
                  styles.cell,
                  cellPlace.at(String(2 * rowIndex + 1), String(column + 1)),
                  isWeakestStep({ weakest }, id)
                    ? markFill.weakest
                    : markFill[pushes[id] ?? "mixed"],
                ]}
              />
            ),
          ),
        )}
        <div
          css={[
            corner.radius_2,
            styles.cell,
            styles.conclusion,
            cellPlace.conclusion(String(2 * layout.rows.length + 1)),
          ]}
        />
      </MapGrid>
    </div>
  );
}
