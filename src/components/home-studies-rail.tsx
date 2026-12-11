"use client";

import Image from "next/image";
import Link from "next/link";
import { useState, type CSSProperties } from "react";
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
          <span className={styles.cta}>Leggi lo studio<Icon name="chevron-right" size={16} /></span>
        </span>
      </Link>
    </li>
  );
}

/**
 * The studies strip on the home page. It scrolls slowly on its own, stops under a
 * mouse, on keyboard focus and with the button (WCAG 2.2.2), never on a touch, and becomes a plain horizontal
 * list when the reader asks for reduced motion. The second copy of the list only
 * closes the loop: it is hidden from assistive technology and from the tab order.
 */
export function HomeStudiesRail({ studies }: Readonly<{ studies: readonly HomeStudy[] }>) {
  const [paused, setPaused] = useState(false);
  const duration = { "--rail-duration": `${studies.length * SECONDS_PER_STUDY}s` } as CSSProperties;
  return (
    <section className={styles.rail} aria-labelledby="home-studies-title" data-home-studies data-paused={paused ? "true" : undefined}>
      <div className={styles.head}>
        <div className={styles.copy}>
          <p className={styles.eyebrow}>In evidenza</p>
          <h2 id="home-studies-title">Gli studi</h2>
          <p>Analisi complete sui dati pubblici, ognuna con metodo, fonti e limiti dichiarati.</p>
        </div>
        <div className={styles.actions}>
          <button type="button" className={styles.pause} aria-pressed={paused} onClick={() => setPaused((value) => !value)}>
            {paused ? "Riprendi lo scorrimento" : "Ferma lo scorrimento"}
          </button>
          <Link prefetch={false} href="/studi" className={styles.all}>
            Tutti gli studi<Icon name="chevron-right" size={16} />
          </Link>
        </div>
      </div>
      <div className={styles.viewport}>
        <div className={styles.track} style={duration}>
          <ul className={styles.list} aria-label="Studi in evidenza">
            {studies.map((study) => <StudyCard key={study.id} study={study} />)}
          </ul>
          <ul className={`${styles.list} ${styles.loop}`} aria-hidden="true" inert>
            {studies.map((study) => <StudyCard key={study.id} study={study} hidden />)}
          </ul>
        </div>
      </div>
    </section>
  );
}
