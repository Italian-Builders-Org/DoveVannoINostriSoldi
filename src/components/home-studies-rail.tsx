"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import type { HomeStudy } from "@/lib/home-studies";
import styles from "./home-studies-rail.module.css";

/** Seconds each card stays in the scrolling strip: slow enough to read a title. */
const SECONDS_PER_STUDY = 7;

function StudyCard({ study, hidden }: Readonly<{ study: HomeStudy; hidden?: boolean }>) {
  return (
    <li className={styles.item} data-home-study={hidden ? undefined : study.id}>
      <Link prefetch={false} href={study.href} className={styles.card} tabIndex={hidden ? -1 : undefined}>
        <span className={styles.media}>
          <Image src={`/home/studi/${study.id}.webp`} alt="" width={640} height={400} sizes="288px" />
        </span>
        <span className={styles.body}>
          <span className={styles.kicker}>
            <span className={styles.kind}>{study.kind}</span>
            <span>{study.topic}</span>
          </span>
          <strong className={styles.title}>{study.title}</strong>
        </span>
      </Link>
    </li>
  );
}

type RailState = "running" | "paused" | "static";

/**
 * The studies strip on the home page. It scrolls slowly on its own, stops under a
 * mouse, on keyboard focus and with the button (WCAG 2.2.2), and becomes a plain
 * horizontal list when the reader asks for reduced motion. The second copy of the
 * list only closes the loop: it is hidden from assistive technology and from the
 * tab order.
 *
 * The movement is a real scroll of the viewport, not a CSS transform: a transform
 * animated on one ~10.000px layer left blank, half painted areas in Safari once
 * the strip moved past what was painted at the start.
 */
export function HomeStudiesRail({ studies }: Readonly<{ studies: readonly HomeStudy[] }>) {
  const [paused, setPaused] = useState(false);
  const [state, setState] = useState<RailState>("running");
  const viewportRef = useRef<HTMLDivElement>(null);
  const pausedRef = useRef(paused);
  const startRef = useRef<() => void>(() => {});

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const [first, copy] = viewport.querySelectorAll("ul");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
    let hovering = false;
    let focused = false;
    let touchUntil = 0;
    let inView = true;
    let position = viewport.scrollLeft;
    let written = position;
    let last = 0;
    let frame = 0;
    let reported: RailState | null = null;
    // Render only when the state changes, never once per frame.
    const show = (next: RailState) => { if (next !== reported) { reported = next; setState(next); } };

    const loopWidth = () => copy.offsetLeft - first.offsetLeft;
    // The button is read at render time; this state covers everything else.
    const current = (): RailState => {
      if (reduced.matches) return "static";
      return hovering || focused || performance.now() < touchUntil ? "paused" : "running";
    };
    const tick = (now: number) => {
      frame = 0;
      const own = current();
      show(own);
      const next = own === "running" && pausedRef.current ? "paused" : own;
      // Paused, hidden or off screen: no frames at all until something changes.
      if (next !== "running" || !inView || document.hidden) {
        last = 0;
        if (next === "paused" && touchUntil > now) window.setTimeout(start, touchUntil - now + 20);
        return;
      }
      {
        const width = loopWidth();
        // Same pace as before: one card every SECONDS_PER_STUDY seconds.
        const speed = width / (studies.length * SECONDS_PER_STUDY);
        if (last) position += speed * Math.min(now - last, 100) / 1000;
        if (width > 0 && position >= width) position -= width;
        // scrollLeft is rounded: keep the exact position and write it only when it moves.
        const rounded = Math.round(position);
        if (rounded !== written) { written = rounded; viewport.scrollLeft = rounded; }
      }
      last = now;
      frame = requestAnimationFrame(tick);
    };
    // The state shows at once (a focus, a click); the movement follows on the next frame.
    function start() { show(current()); if (!frame) frame = requestAnimationFrame(tick); }
    startRef.current = start;

    // A swipe or a scroll by hand moves the strip: carry on from there, inside the loop.
    const onScroll = () => {
      if (Math.abs(viewport.scrollLeft - written) <= 1) return;
      const width = loopWidth();
      position = width > 0 ? viewport.scrollLeft % width : viewport.scrollLeft;
      written = viewport.scrollLeft;
      if (width > 0 && viewport.scrollLeft >= width) { written = Math.round(position); viewport.scrollLeft = written; }
      start();
    };
    const onEnter = (event: PointerEvent) => { if (event.pointerType === "mouse" && finePointer.matches) { hovering = true; start(); } };
    const onLeave = () => { hovering = false; start(); };
    // A finger stops the strip while it is down and shortly after: no stuck :hover.
    const onTouch = () => { touchUntil = performance.now() + 2500; start(); };
    const onFocus = () => { focused = viewport.querySelector(":focus-visible") !== null; start(); };
    const onBlur = (event: FocusEvent) => {
      const next = event.relatedTarget;
      focused = next instanceof Element && viewport.contains(next);
      start();
    };
    const observer = new IntersectionObserver(([entry]) => { inView = entry.isIntersecting; start(); });
    observer.observe(viewport);
    viewport.addEventListener("scroll", onScroll, { passive: true });
    viewport.addEventListener("pointerenter", onEnter);
    viewport.addEventListener("pointerleave", onLeave);
    viewport.addEventListener("touchstart", onTouch, { passive: true });
    viewport.addEventListener("touchend", onTouch, { passive: true });
    viewport.addEventListener("focusin", onFocus);
    viewport.addEventListener("focusout", onBlur);
    document.addEventListener("visibilitychange", start);
    reduced.addEventListener("change", start);
    start();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      viewport.removeEventListener("scroll", onScroll);
      viewport.removeEventListener("pointerenter", onEnter);
      viewport.removeEventListener("pointerleave", onLeave);
      viewport.removeEventListener("touchstart", onTouch);
      viewport.removeEventListener("touchend", onTouch);
      viewport.removeEventListener("focusin", onFocus);
      viewport.removeEventListener("focusout", onBlur);
      document.removeEventListener("visibilitychange", start);
      reduced.removeEventListener("change", start);
    };
  }, [studies.length]);

  // The button shows at once, in the same render as its label.
  const shown: RailState = state === "running" && paused ? "paused" : state;

  useEffect(() => {
    pausedRef.current = paused;
    startRef.current();
  }, [paused]);

  return (
    <section className={styles.rail} aria-labelledby="home-studies-title" data-home-studies data-rail-state={shown}>
      <div className={styles.head}>
        <div className={styles.copy}>
          <h2 id="home-studies-title">Studi in evidenza</h2>
        </div>
        <div className={styles.actions}>
          <button type="button" className={styles.pause} aria-pressed={paused} onClick={() => setPaused((value) => !value)}>
            {paused ? "Riprendi scorrimento" : "Pausa scorrimento"}
          </button>
          <Link prefetch={false} href="/studi" className={styles.all}>
            Tutti gli studi<Icon name="chevron-right" size={16} />
          </Link>
        </div>
      </div>
      <div className={styles.frame}>
        <div className={styles.viewport} ref={viewportRef}>
          <div className={styles.track}>
            <ul className={styles.list} aria-label="Studi in evidenza">
              {studies.map((study) => <StudyCard key={study.id} study={study} />)}
            </ul>
            <ul className={`${styles.list} ${styles.loop}`} aria-hidden="true" inert>
              {studies.map((study) => <StudyCard key={study.id} study={study} hidden />)}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
