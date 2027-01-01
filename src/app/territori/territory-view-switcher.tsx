"use client";

import type { KeyboardEvent, ReactNode } from "react";
import { useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import styles from "./territori.module.css";

type TerritoryView = "grafico" | "tabella";

const VIEWS: readonly { id: TerritoryView; label: string }[] = [
  { id: "grafico", label: "Grafico" },
  { id: "tabella", label: "Tabella" },
];

export function TerritoryViewSwitcher({
  initialView,
  chart,
  table,
}: {
  initialView: TerritoryView;
  chart: ReactNode;
  table: ReactNode;
}) {
  const router = useRouter();
  const id = useId();
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const [view, setView] = useState<TerritoryView>(initialView);
  // Follow the URL (links, back and forward) without a remount: the page used to key
  // this component on the view, and each choice dropped the keyboard focus on <body>.
  const [urlView, setUrlView] = useState<TerritoryView>(initialView);
  if (initialView !== urlView) {
    setUrlView(initialView);
    setView(initialView);
  }

  const choose = (next: TerritoryView) => {
    setView(next);
    const url = new URL(window.location.href);
    if (next === "grafico") url.searchParams.delete("vista");
    else url.searchParams.set("vista", next);
    router.replace(`${url.pathname}?${url.searchParams.toString()}`, { scroll: false });
  };

  const moveWithKeys = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const next = event.key === "ArrowRight" ? (index + 1) % VIEWS.length
      : event.key === "ArrowLeft" ? (index + VIEWS.length - 1) % VIEWS.length
      : event.key === "Home" ? 0 : event.key === "End" ? VIEWS.length - 1 : null;
    if (next === null) return;
    event.preventDefault();
    tabs.current[next]?.focus();
    if (VIEWS[next].id !== view) choose(VIEWS[next].id);
  };

  return (
    <div className={styles.viewBlock}>
      <div className={`segmented ${styles.viewSelector}`} role="tablist" aria-label="Vista dei dati regionali">
        {VIEWS.map((option, index) => (
          <button
            key={option.id}
            ref={(node) => { tabs.current[index] = node; }}
            type="button"
            role="tab"
            id={`${id}-${option.id}`}
            aria-selected={view === option.id}
            aria-controls={`${id}-panel`}
            tabIndex={view === option.id ? 0 : -1}
            onClick={() => choose(option.id)}
            onKeyDown={(event) => moveWithKeys(event, index)}
          >
            {option.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${view}`}>{view === "grafico" ? chart : table}</div>
    </div>
  );
}
