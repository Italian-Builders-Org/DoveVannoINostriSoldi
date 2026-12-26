"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import styles from "./comuni.module.css";

type SectionLink = Readonly<{ href: `#${string}`; label: string }>;

type ComuniSectionNavProps = Readonly<{
  links: readonly SectionLink[];
  compareHref: string;
}>;

/**
 * Sticky section bar of the dossier. The links work without JavaScript; the
 * script adds two things: the section in view gets `aria-current="true"`, and
 * the immersive bar's height is published as `--comuni-chrome-height` so the
 * nav sits right under it even when the bar wraps on a phone.
 */
export function ComuniSectionNav({ links, compareHref }: ComuniSectionNavProps) {
  const navRef = useRef<HTMLElement>(null);
  const pickedRef = useRef<string | null>(null);
  const [active, setActive] = useState<string | null>(null);

  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const page = nav.closest<HTMLElement>("[data-immersive-page]");
    const chrome = page?.querySelector<HTMLElement>(":scope > header") ?? null;
    const publish = () => {
      if (page && chrome) page.style.setProperty("--comuni-chrome-height", `${chrome.offsetHeight}px`);
    };
    const resize = new ResizeObserver(publish);
    if (chrome) resize.observe(chrome);
    publish();

    const targets = links
      .map((link) => document.getElementById(link.href.slice(1)))
      .filter((target): target is HTMLElement => target !== null);
    let frame = 0;
    const update = () => {
      frame = 0;
      const line = nav.getBoundingClientRect().bottom + 24;
      const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
      let current: HTMLElement | null = null;
      for (const target of targets) {
        const top = target.getBoundingClientRect().top;
        // At the bottom of the page the last sections may never reach the line:
        // the last one whose top is on screen is the one being read.
        if (!(top <= line || (atEnd && top < window.innerHeight))) continue;
        // Two columns side by side start together: the left one leads.
        if (current && Math.abs(current.getBoundingClientRect().top - top) < 2) continue;
        current = target;
      }
      // Side-by-side sections share a top: keep the one the reader picked.
      const picked = pickedRef.current ? document.getElementById(pickedRef.current.slice(1)) : null;
      if (current && picked && Math.abs(picked.getBoundingClientRect().top - current.getBoundingClientRect().top) < 2) {
        current = picked;
      }
      // Above the first section (the dossier head) the reader is about to read it: mark it, so the
      // bar always shows where you are, like the atlas tabs.
      current ??= targets[0] ?? null;
      setActive(current ? `#${current.id}` : null);
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      resize.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [links]);

  // On a phone the bar scrolls sideways: bring the active link into it.
  useEffect(() => {
    const nav = navRef.current;
    const link = nav?.querySelector<HTMLElement>('a[aria-current="true"]');
    if (!nav || !link) return;
    // Measure from the boxes: offsetLeft depends on which ancestor is positioned
    // (the bar itself here), so subtracting nav.offsetLeft shifted the link by the
    // bar's own margin and let a link 6px past the edge pass as visible.
    const left = link.getBoundingClientRect().left - nav.getBoundingClientRect().left - nav.clientLeft + nav.scrollLeft;
    const right = left + link.getBoundingClientRect().width;
    if (left >= nav.scrollLeft && right <= nav.scrollLeft + nav.clientWidth) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    nav.scrollTo({ left: Math.max(0, left - 16), behavior: reduce ? "auto" : "smooth" });
  }, [active]);

  return (
    <nav ref={navRef} className={`tab-bar ${styles.domainNav}`} aria-label="Sezioni della scheda">
      {links.map((link) => (
        <a
          key={link.href}
          href={link.href}
          aria-current={active === link.href ? "true" : undefined}
          onClick={() => {
            pickedRef.current = link.href;
          }}
        >
          {link.label}
        </a>
      ))}
      <Link className={styles.domainNavExit} href={compareHref} prefetch={false}>Confronta</Link>
    </nav>
  );
}
