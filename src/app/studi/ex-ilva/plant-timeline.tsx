"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";

import type { TimeScale } from "@/lib/ex-ilva-timeline";

import styles from "./plant-map.module.css";

const SETTLE_MS = 220;
const KEY_STEPS: Record<string, number> = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10 };

export type Era = { from: number; short: string };

/** The thumb follows the pointer freely and settles on the year when released. */
export function PlantTimeline({
  scale,
  eras,
  ticks,
  marks,
  year,
  valueText,
  onYear,
}: {
  scale: TimeScale;
  eras: Era[];
  ticks: number[];
  /** Year of each event, one mark apiece. The marks let clicks through to the slider. */
  marks: number[];
  year: number;
  valueText: string;
  onYear: (year: number) => void;
}) {
  const [position, setPosition] = useState(() => scale.centre(year));
  const positionRef = useRef(position);
  const dragging = useRef(false);
  const frame = useRef(0);

  const place = useCallback((next: number) => {
    positionRef.current = next;
    setPosition(next);
  }, []);
  const settle = useCallback((target: number) => {
    cancelAnimationFrame(frame.current);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      frame.current = requestAnimationFrame(() => place(target));
      return;
    }
    const from = positionRef.current;
    const begin = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - begin) / SETTLE_MS);
      place(from + (target - from) * (1 - (1 - t) ** 3));
      if (t < 1) frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
  }, [place]);

  // A year chosen elsewhere (chart, menu, keyboard) moves the thumb too.
  useEffect(() => {
    if (!dragging.current) settle(scale.centre(year));
    return () => cancelAnimationFrame(frame.current);
  }, [scale, settle, year]);

  const release = () => {
    if (!dragging.current) return;
    dragging.current = false;
    settle(scale.centre(year));
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const next = event.key === "Home" ? scale.first : event.key === "End" ? scale.last : KEY_STEPS[event.key] ? year + KEY_STEPS[event.key] : null;
    if (next === null) return;
    event.preventDefault();
    onYear(Math.min(scale.last, Math.max(scale.first, next)));
  };
  const percent = (at: number) => `${(at / scale.total) * 100}%`;

  return (
    <div className={styles.timeline}>
      <div className={styles.marks} aria-hidden="true">
        {[...new Set(marks)].map((mark) => (
          <span key={mark} data-selected={mark === year} style={{ left: percent(scale.centre(mark)) }}>
            {marks.filter((m) => m === mark).map((_, i) => <i key={i} />)}
          </span>
        ))}
      </div>
      <input
        type="range"
        min={0}
        max={scale.total}
        step="any"
        value={position}
        aria-label="Anno"
        aria-valuetext={valueText}
        onPointerDown={() => {
          cancelAnimationFrame(frame.current);
          dragging.current = true;
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onBlur={release}
        onKeyDown={onKeyDown}
        onChange={(event) => {
          const next = Number(event.target.value);
          place(next);
          const chosen = scale.yearAt(next);
          if (chosen !== year) onYear(chosen);
        }}
        data-plant-slider={year}
      />
      <div className={styles.scale} aria-hidden="true">
        <div className={styles.eras}>
          {eras.map((era, i) => {
            const left = scale.start(era.from);
            const right = scale.start(eras[i + 1]?.from ?? scale.last + 1);
            return <span key={era.from} title={era.short} style={{ left: percent(left), width: percent(right - left) }}>{era.short}</span>;
          })}
        </div>
        <div className={styles.ticks}>
          {ticks.map((tick) => <span key={tick} style={{ left: percent(scale.centre(tick)) }}>{tick}</span>)}
        </div>
      </div>
    </div>
  );
}
