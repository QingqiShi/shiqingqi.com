"use client";

import { CaretLeftIcon } from "@phosphor-icons/react/dist/ssr/CaretLeft";
import { CaretRightIcon } from "@phosphor-icons/react/dist/ssr/CaretRight";
import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { breakpoints, pointer } from "@tuja/ui/breakpoints.stylex";
import { color } from "@tuja/ui/color.stylex";
import { pageGutter } from "@tuja/ui/primitives/page-column.stylex";
import { buttonReset } from "@tuja/ui/primitives/reset.stylex";
import { border } from "@tuja/ui/tokens.stylex";
import { useRef, useState } from "react";
import { homeTokens } from "../home-layout.stylex.ts";
import { HubGlow } from "../hub-glow/hub-glow.tsx";
import { ProjectCard } from "./project-card.tsx";
import { wheelLayout, wheelTokens } from "./project-wheel.stylex.ts";
import { useFlywheel } from "./use-flywheel.ts";
import { useProjects } from "./use-projects.ts";
import { WheelRim } from "./wheel-rim.tsx";

/** The projects as a wheel. The one at the top shows in the middle of it. */
export function ProjectWheel() {
  const rootRef = useRef<HTMLDivElement>(null);
  const wheelRef = useRef<HTMLDivElement>(null);
  const rimRef = useRef<SVGSVGElement>(null);
  const iconsRef = useRef<(HTMLButtonElement | null)[]>([]);

  const projects = useProjects();
  const [turned, setTurned] = useState<number>();

  const { passing, settled, isTouched, holdOn, turnTo, turnBy, turnOn } =
    useFlywheel(projects.length, {
      root: rootRef,
      wheel: wheelRef,
      rim: rimRef,
      icons: iconsRef,
    });
  if (turned !== undefined && settled !== undefined && turned !== settled) {
    setTurned(undefined);
  }

  return (
    <div ref={rootRef} css={styles.root}>
      <div ref={wheelRef} css={styles.wheel}>
        <HubGlow />
        <WheelRim ref={rimRef} slots={projects.length} />
        {projects.map(({ id, icon: Icon, tone, name }, slot) => (
          <button
            key={id}
            ref={(element) => {
              iconsRef.current[slot] = element;
            }}
            type="button"
            data-wheel-icon=""
            aria-label={name}
            aria-pressed={slot === passing}
            tabIndex={slot === passing ? 0 : -1}
            onClick={() => {
              turnTo(slot);
            }}
            css={[buttonReset.base, styles.icon, tone]}
          >
            <Icon
              weight="fill"
              aria-hidden="true"
              {...stylex.props(styles.glyph)}
            />
            <Icon
              weight="fill"
              aria-hidden="true"
              {...stylex.props(styles.glyph, styles.litGlyph)}
            />
          </button>
        ))}
        <div css={styles.hub}>
          {projects.map((project, slot) => (
            <ProjectCard
              key={project.id}
              project={project}
              isShown={slot === passing}
              isCurrent={slot === settled}
              isTurned={slot === turned}
              onTurn={() => {
                holdOn(slot);
                setTurned(slot === turned ? undefined : slot);
              }}
              onControl={() => {
                holdOn(slot);
              }}
              onEnded={() => {
                if (!isTouched) turnOn();
              }}
            />
          ))}
        </div>
        {[
          {
            by: -1,
            Icon: CaretLeftIcon,
            label: t({ en: "Previous project", zh: "上一个项目" }),
          },
          {
            by: 1,
            Icon: CaretRightIcon,
            label: t({ en: "Next project", zh: "下一个项目" }),
          },
        ].map(({ by, Icon, label }) => (
          <button
            key={by}
            type="button"
            aria-label={label}
            onClick={() => {
              turnBy(by);
            }}
            css={[
              buttonReset.base,
              styles.arrow,
              styles.arrowAt((by * 180) / projects.length),
            ]}
          >
            <Icon
              weight="bold"
              aria-hidden="true"
              {...stylex.props(styles.arrowGlyph)}
            />
          </button>
        ))}
      </div>
    </div>
  );
}

const styles = stylex.create({
  root: {
    position: "relative",
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr)",
    alignItems: "center",
    justifyItems: { default: "center", [wheelLayout.BESIDE]: "start" },
    blockSize: {
      default: `max(${homeTokens.screen}, calc(${wheelTokens.radius} * 2.44))`,
      [wheelLayout.BESIDE]: homeTokens.screen,
    },
    paddingInlineStart: {
      default: null,
      [wheelLayout.BESIDE]: `max(calc(28px + ${pageGutter.inlineStart}), calc((100vw - ${wheelTokens.radius} * 2 - 48px - 20rem) / 2))`,
    },
    // On a low phone an icon at the foot of the wheel reaches past this screen.
    overflowX: "clip",
    // A finger that moves up or down scrolls the page, except along the rim.
    touchAction: "pan-y",
    userSelect: "none",
    cursor: { default: "grab", ":active": "grabbing" },
  },
  wheel: {
    position: "relative",
    flexShrink: 0,
    inlineSize: `calc(${wheelTokens.radius} * 2)`,
    blockSize: `calc(${wheelTokens.radius} * 2)`,
    translate: {
      default: `0 calc(${homeTokens.screen} * 0.045)`,
      // Between the blur under the buttons at the top and the toolbar at the foot.
      "@media (max-width: 599px) and (max-height: 640px) and (orientation: portrait)":
        "0 49px",
      [breakpoints.md]: `0 calc(${homeTokens.screen} * 0.015)`,
      [wheelLayout.BESIDE]: "0 0",
    },
  },
  icon: {
    position: "absolute",
    insetInlineStart: "calc(50% - 28px)",
    insetBlockStart: "calc(50% - 28px)",
    display: "grid",
    placeItems: "center",
    inlineSize: "56px",
    blockSize: "56px",
    borderRadius: border.radius_round,
    cornerShape: "round",
    willChange: "translate, scale",
  },
  glyph: {
    gridArea: "1 / 1",
    inlineSize: { default: "34px", [breakpoints.md]: "40px" },
    blockSize: { default: "34px", [breakpoints.md]: "40px" },
    color: `color-mix(in oklab, ${color.mutedForeground} 60%, transparent)`,
  },
  litGlyph: {
    color: "inherit",
    opacity: 0,
  },
  hub: {
    position: "absolute",
    inset: 0,
    display: "grid",
    placeItems: "center",
    pointerEvents: "none",
  },
  arrow: {
    position: "absolute",
    inset: 0,
    margin: "auto",
    display: "grid",
    placeItems: "center",
    inlineSize: "40px",
    blockSize: "40px",
    borderRadius: border.radius_round,
    cornerShape: "round",
    color: {
      default: color.mutedForeground,
      [pointer.canHover]: {
        default: color.mutedForeground,
        ":hover": color.foreground,
      },
    },
  },
  arrowAt: (degrees: number) => ({
    transform: `rotate(${String(degrees)}deg) translateY(calc(${wheelTokens.radius} * -1))`,
  }),
  arrowGlyph: {
    inlineSize: `clamp(20px, ${wheelTokens.radius} * 0.08, 32px)`,
    blockSize: `clamp(20px, ${wheelTokens.radius} * 0.08, 32px)`,
  },
});
