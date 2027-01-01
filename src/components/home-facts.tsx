"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { ShareFactButton } from "@/components/share-fact/ShareFactButton";
import type { HomeFact } from "@/lib/home-facts";
import styles from "./home-facts.module.css";

function Drawing({ fact: { value, visual } }: { fact: Pick<HomeFact, "value" | "visual"> }) {
  if (visual.kind === "dots") {
    return (
      <div className={styles.drawing}>
        <div className={styles.dots} aria-hidden="true" style={{ gridTemplateColumns: `repeat(${visual.of > 10 ? Math.ceil(visual.of / 2) : visual.of}, 1fr)` }}>
          {Array.from({ length: visual.of }, (_, index) => <span key={index} data-on={index < visual.on} />)}
        </div>
        <strong className={styles.amount}>{value}</strong>
      </div>
    );
  }
  return (
    <dl className={styles.drawing}>
      {visual.bars.map((bar) => (
        <div key={bar.label}>
          <dt>{bar.label}</dt>
          <dd className={styles.amount}>{bar.amount}</dd>
          <dd className={styles.track} aria-hidden="true"><span style={{ width: `${bar.width}%` }} /></dd>
        </div>
      ))}
    </dl>
  );
}

/** Carosello a scorrimento nativo: niente avvio automatico, frecce per mouse e tastiera, dito sul telefono. */
export function HomeFacts({ facts }: { facts: readonly HomeFact[] }) {
  const list = useRef<HTMLUListElement>(null);
  const [edge, setEdge] = useState({ start: true, end: false });
  if (facts.length === 0) return null;

  function update() {
    const box = list.current;
    if (!box) return;
    const start = box.scrollLeft < 8;
    const end = box.scrollLeft + box.clientWidth > box.scrollWidth - 8;
    setEdge((current) => (current.start === start && current.end === end ? current : { start, end }));
  }
  function move(direction: 1 | -1) {
    const box = list.current;
    const card = box?.firstElementChild;
    if (!box || !card) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    box.scrollBy({ left: direction * card.getBoundingClientRect().width, behavior: reduced ? "auto" : "smooth" });
  }

  return (
    <section className={styles.facts} aria-labelledby="home-facts-title">
      <div className={styles.head}>
        <h2 id="home-facts-title">Lo sapevi che…</h2>
        {/* aria-disabled and not disabled: at the last card the button keeps the keyboard focus. */}
        <div className={styles.controls}>
          <button type="button" aria-label="Notizia precedente" aria-disabled={edge.start} onClick={() => move(-1)}><Icon name="chevron-left" size={22} /></button>
          <button type="button" aria-label="Notizia successiva" aria-disabled={edge.end} onClick={() => move(1)}><Icon name="chevron-right" size={22} /></button>
        </div>
      </div>
      <ul className={styles.list} ref={list} onScroll={update}>
        {facts.map(({ id, sourceHref, ...fact }) => (
          <li key={id} className={styles.card} data-color={fact.color}>
            <h3>{fact.title}</h3>
            <Drawing fact={fact} />
            {fact.detail ? <p className={styles.detail}>{fact.detail}</p> : null}
            <p className={styles.source}>
              Fonte: <a href={sourceHref} target="_blank" rel="noopener noreferrer">{fact.source}</a>
            </p>
            <div className={styles.actions}>
              <ShareFactButton {...fact} />
              <Link prefetch={false} href={fact.path} aria-label={`Scopri di più: ${fact.title}`}>Scopri di più</Link>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
