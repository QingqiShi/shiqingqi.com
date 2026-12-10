"use client";

import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react/dist/ssr/ArrowCounterClockwise";
import { ListBulletsIcon } from "@phosphor-icons/react/dist/ssr/ListBullets";
import { PauseIcon } from "@phosphor-icons/react/dist/ssr/Pause";
import { PlayIcon } from "@phosphor-icons/react/dist/ssr/Play";
import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Button } from "@tuja/ui/components/button";
import { MenuButton } from "@tuja/ui/components/menu-button";
import { MenuItem } from "@tuja/ui/components/menu-item";
import { Slider } from "@tuja/ui/components/slider";
import { row, stack } from "@tuja/ui/primitives/stack.stylex";
import { useState } from "react";
import type { Replay } from "./build-replay.ts";
import { displayTime } from "./session-label.ts";
import type { usePlayback } from "./use-playback.ts";

const SPEEDS = [1, 2, 4];

const styles = stylex.create({
  menu: { minInlineSize: "14rem" },
  slider: { flexGrow: 1, minInlineSize: 0 },
});

/** The controls of a replay: play and pause, the time, the speed and the parts. */
export function ReplayControls({
  replay,
  player,
  index,
}: {
  replay: Replay;
  player: ReturnType<typeof usePlayback>;
  /** The position in the replay of the newest entry shown. */
  index: number;
}) {
  const locale = useLocale();
  const meetingText = t({ en: "Meeting", zh: "开会" });
  const apartText = t({ en: "Working apart", zh: "各自工作" });
  const [menuOpen, setMenuOpen] = useState(false);
  const time = (at: number) => displayTime(new Date(at), locale);
  const chapter = replay.chapters.findIndex((part) => index < part.to);

  return (
    <div css={row.inline}>
      <Button
        look="primary"
        aria-label={
          player.playing
            ? t({ en: "Pause", zh: "暂停" })
            : player.ended
              ? t({ en: "Play again", zh: "重播" })
              : t({ en: "Play", zh: "播放" })
        }
        icon={
          player.ended ? (
            <ArrowCounterClockwiseIcon weight="bold" />
          ) : player.playing ? (
            <PauseIcon weight="fill" />
          ) : (
            <PlayIcon weight="fill" />
          )
        }
        onClick={player.toggle}
      />
      <Slider
        label={t({ en: "Time", zh: "时间" })}
        labelHidden
        css={styles.slider}
        min={0}
        max={replay.duration}
        step={500}
        value={player.position}
        onChange={player.seek}
        readout={time(replay.lines[index].happenedAt)}
      />
      <Button
        look="ghost"
        size="sm"
        aria-label={t({ en: "Speed {n}×", zh: "速度 {n}×" }).replace(
          "{n}",
          String(player.speed),
        )}
        onClick={() => {
          const next = SPEEDS.indexOf(player.speed) + 1;
          player.setSpeed(SPEEDS[next % SPEEDS.length]);
        }}
      >
        {`${String(player.speed)}×`}
      </Button>
      <MenuButton
        position="topRight"
        open={menuOpen}
        onOpenChange={setMenuOpen}
        buttonProps={{
          look: "ghost",
          size: "sm",
          icon: <ListBulletsIcon weight="bold" />,
          "aria-label": t({ en: "Parts of the session", zh: "片段" }),
        }}
        menuContent={
          <div css={[stack.rows, styles.menu]}>
            {replay.chapters.map((part, key) => (
              <MenuItem
                key={part.from}
                current={key === chapter}
                trailing={time(replay.lines[part.from].happenedAt)}
                onClick={() => {
                  setMenuOpen(false);
                  player.seek(replay.lines[part.from].at);
                }}
              >
                {part.meeting ? meetingText : apartText}
              </MenuItem>
            ))}
          </div>
        }
      />
    </div>
  );
}
