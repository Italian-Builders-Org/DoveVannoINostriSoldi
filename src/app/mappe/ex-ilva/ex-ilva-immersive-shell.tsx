"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { ImmersiveBar } from "@/components/immersive-bar";
import { Icon } from "@/components/icons";
import { ExIlvaMapSourcesBody } from "@/lib/ex-ilva-map-sources";
import { PLANT_EVENTS } from "@/lib/ex-ilva-events";
import {
  ERAS,
  EVENT_MARKS,
  EVENT_YEARS,
  KEY_YEARS,
  MAP_FIRST_YEAR,
  ownerOf,
  STUDY_FIRST_YEAR,
  TICKS,
} from "@/lib/ex-ilva-plant-explorer-data";
import { money, type Category, type YearRow } from "@/lib/ex-ilva";
import { timeScale } from "@/lib/ex-ilva-timeline";
import { getTheme, subscribeToTheme, type Theme } from "@/lib/theme";

import { PlantMap } from "@/app/studi/ex-ilva/plant-map";
import { PlantTimeline } from "@/app/studi/ex-ilva/plant-timeline";
import mapStyles from "@/app/studi/ex-ilva/plant-map.module.css";

import immersiveStyles from "./ex-ilva-immersive.module.css";
import mobilitaStyles from "../mobilita/mobilita.module.css";

export function ExIlvaImmersiveShell({ byYear, observedYear }: { byYear: YearRow[]; observedYear: number }) {
  const [mapYear, setMapYear] = useState(() => Math.min(2023, observedYear));
  const [open, setOpen] = useState(false);
  const hoverCapable = useSyncExternalStore(
    (onStoreChange) => {
      const media = window.matchMedia("(hover: hover) and (pointer: fine)");
      media.addEventListener("change", onStoreChange);
      return () => media.removeEventListener("change", onStoreChange);
    },
    () => window.matchMedia("(hover: hover) and (pointer: fine)").matches,
    () => false,
  );
  const addressTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const theme = useSyncExternalStore<Theme>(subscribeToTheme, getTheme, () => "light");
  const scale = useMemo(() => timeScale(MAP_FIRST_YEAR, observedYear, KEY_YEARS), [observedYear]);

  const pickYear = useCallback(
    (next: number) => {
      const shown = Math.min(next, observedYear);
      setMapYear(shown);
      clearTimeout(addressTimer.current);
      addressTimer.current = setTimeout(() => window.history.replaceState(null, "", `#anno-${shown}`), 400);
    },
    [observedYear],
  );

  useEffect(() => {
    const shared = Number(/^#anno-(\d{4})$/u.exec(window.location.hash)?.[1]);
    if (!(shared >= MAP_FIRST_YEAR && shared <= observedYear)) return;
    const frame = requestAnimationFrame(() => setMapYear(shared));
    return () => cancelAnimationFrame(frame);
  }, [observedYear]);

  useEffect(() => () => clearTimeout(addressTimer.current), []);

  const events = PLANT_EVENTS.filter((e) => e.year === mapYear);
  const previousEvent = EVENT_YEARS.findLast((y) => y < mapYear);
  const nextEvent = EVENT_YEARS.find((y) => y > mapYear);
  const mapRow = byYear.find((r) => r.year === mapYear);
  const sumOf = (row: Partial<Record<Category, number>> | undefined) => Object.values(row ?? {}).reduce((a, v) => a + v, 0);
  const owner = ownerOf(mapYear);
  const mapPaid = sumOf(mapRow?.paid);
  const mapAuthorized = sumOf(mapRow?.authorized);

  const sourceStyles = {
    legend: immersiveStyles.sourceLegend,
    glossary: immersiveStyles.sourceGlossary,
    note: immersiveStyles.sourceNote,
  };

  return (
    <main className={`${mobilitaStyles.immersivePage} ${immersiveStyles.page}`} data-immersive-page="ex-ilva">
      <h1 className="sr-only">L&apos;ex Ilva nel tempo</h1>
      <ImmersiveBar
        map="ex-ilva"
        sourcesTitle="Legenda, impianti e limiti del modello"
        sources={<ExIlvaMapSourcesBody year={mapYear} theme={theme} styles={sourceStyles} />}
      />
      <div className={immersiveStyles.stage}>
        <PlantMap year={mapYear} layout="immersive" eager />
        <section
          className={immersiveStyles.dock}
          data-open={open}
          aria-label="Linea del tempo e importi per anno"
          onPointerEnter={() => {
            if (hoverCapable) setOpen(true);
          }}
          onPointerLeave={() => {
            if (hoverCapable) setOpen(false);
          }}
        >
          <div className={immersiveStyles.dockHead}>
            <div className={immersiveStyles.summary} aria-live="polite" data-plant-panel={mapYear}>
              <p className={immersiveStyles.year}>{mapYear}</p>
              <p className={immersiveStyles.owner}>
                {owner.label} (
                <a href={owner.source.url} target="_blank" rel="noreferrer">
                  {owner.source.label}
                </a>
                )
              </p>
              {mapYear < STUDY_FIRST_YEAR ? (
                <p className={immersiveStyles.owner}>Lo studio degli importi parte dal {STUDY_FIRST_YEAR}.</p>
              ) : (
                <dl className={immersiveStyles.amounts}>
                  <div data-plant-amount="paid">
                    <dt>Versati</dt>
                    <dd>{mapPaid ? money(mapPaid) : "nessuna voce"}</dd>
                  </div>
                  <div data-plant-amount="authorized">
                    <dt>Stanziati per legge</dt>
                    <dd>{mapAuthorized ? money(mapAuthorized) : "nessuna voce"}</dd>
                  </div>
                </dl>
              )}
            </div>
            <button
              type="button"
              className={`map-action ${immersiveStyles.toggle}`}
              aria-expanded={open}
              aria-controls="ex-ilva-timeline-body"
              onClick={() => setOpen((value) => !value)}
            >
              Linea del tempo
              <Icon name="chevron-down" size={16} />
            </button>
          </div>
          <div className={immersiveStyles.dockBody} id="ex-ilva-timeline-body">
            <PlantTimeline
              scale={scale}
              eras={[...ERAS]}
              ticks={TICKS}
              marks={EVENT_MARKS}
              year={mapYear}
              valueText={`${mapYear}, ${owner.label}`}
              onYear={pickYear}
            />
            <section className={`${mapStyles.events} ${immersiveStyles.events}`} aria-label={`Eventi del ${mapYear}`}>
              <div className={mapStyles.eventSteps}>
                <button type="button" disabled={previousEvent === undefined} onClick={() => pickYear(previousEvent!)} data-event-step="previous">
                  <span>Evento </span>precedente{previousEvent ? ` (${previousEvent})` : ""}
                </button>
                <button type="button" disabled={nextEvent === undefined} onClick={() => pickYear(nextEvent!)} data-event-step="next">
                  <span>Evento </span>successivo{nextEvent ? ` (${nextEvent})` : ""}
                </button>
              </div>
              {events.length === 0 ? (
                <p className={mapStyles.owner}>Nessun evento in elenco per il {mapYear}.</p>
              ) : (
                <ul>
                  {events.map((e) => (
                    <li key={e.title} data-plant-event>
                      <small>{e.date}</small>
                      <strong>{e.title}</strong>
                      <p>
                        {e.text}{" "}
                        <a href={e.source.url} target="_blank" rel="noreferrer">
                          {e.source.label}
                        </a>
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </section>
      </div>
    </main>
  );
}