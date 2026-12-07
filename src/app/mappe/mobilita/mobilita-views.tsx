"use client";

import dynamic from "next/dynamic";
import { useCallback, useSyncExternalStore, type MouseEvent } from "react";
import styles from "./mobilita.module.css";

/**
 * Two views of the same mobility map, switched in place:
 * - "velocita": scheduled speeds for every city (static GTFS explorer);
 * - "bus-live": where Roma's buses are right now (GTFS-Realtime).
 * The view lives in `?vista=` so it can be shared; the page stays static and
 * the live map (MapLibre, polling) is downloaded only when opened.
 */
export type MobilitaView = "velocita" | "bus-live";

export const LIVE_VIEW_PARAM = "vista";
export const LIVE_VIEW_VALUE = "bus-live";
const EVENT = "dvns:mobilita-view";

const RomaLiveMap = dynamic(() => import("./_live/roma-live-map").then((m) => m.RomaLiveMap), {
  ssr: false,
  loading: () => (
    <div className={styles.liveLoading} role="status">
      Caricamento della mappa in tempo reale…
    </div>
  ),
});

function readView(): MobilitaView {
  try {
    return new URLSearchParams(window.location.search).get(LIVE_VIEW_PARAM) === LIVE_VIEW_VALUE
      ? "bus-live"
      : "velocita";
  } catch {
    return "velocita";
  }
}

function subscribe(callback: () => void) {
  window.addEventListener("popstate", callback);
  window.addEventListener(EVENT, callback);
  return () => {
    window.removeEventListener("popstate", callback);
    window.removeEventListener(EVENT, callback);
  };
}

const serverView = (): MobilitaView => "velocita";

export function useMobilitaView() {
  const view = useSyncExternalStore(subscribe, readView, serverView);
  const setView = useCallback((next: MobilitaView) => {
    if (next === readView()) return;
    const url = new URL(window.location.href);
    if (next === "bus-live") url.searchParams.set(LIVE_VIEW_PARAM, LIVE_VIEW_VALUE);
    else {
      url.searchParams.delete(LIVE_VIEW_PARAM);
      url.searchParams.delete("linea");
      url.searchParams.delete("vettura");
      url.searchParams.delete("fermata");
    }
    // A history entry, not a Next navigation: no RSC request for a view switch.
    window.history.pushState(window.history.state, "", url);
    window.dispatchEvent(new Event(EVENT));
  }, []);
  return [view, setView] as const;
}

/** Skip link that follows the active view: the hidden iframe is not a target. */
export function MobilitaSkipLink({ className }: { className: string }) {
  const [view] = useMobilitaView();
  return view === "bus-live" ? (
    <a className={className} href="#roma-live-search">
      Vai alla ricerca linee
    </a>
  ) : (
    <a className={className} href="#mobilita-viewer">
      Vai alla mappa
    </a>
  );
}

const SPEED_HREF = "/mappe/mobilita";
const LIVE_HREF = `/mappe/mobilita?${LIVE_VIEW_PARAM}=${LIVE_VIEW_VALUE}`;

/**
 * The two views of the map as one switch, the site's segmented control, in
 * both views. Real links: a tap before hydration (seconds on a phone) still
 * changes view by navigation; once hydrated, the switch happens in place.
 */
export function MobilitaViewSwitch() {
  const [view, setView] = useMobilitaView();
  const live = view === "bus-live";
  const go = (next: MobilitaView) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    setView(next);
  };
  return (
    <nav className="segmented" aria-label="Vista della mappa">
      <a href={SPEED_HREF} aria-current={live ? undefined : "page"} onClick={go("velocita")}>
        Velocità
      </a>
      <a href={LIVE_HREF} aria-current={live ? "page" : undefined} onClick={go("bus-live")}>
        <span className={styles.liveDot} aria-hidden="true" />
        Tempo reale
      </a>
    </nav>
  );
}

export function MobilitaViewBody({ explorerSrc }: { explorerSrc: string }) {
  const [view] = useMobilitaView();
  const live = view === "bus-live";
  return (
    <div className={styles.viewBody}>
      {/* The speed map lives in an iframe: name the page here. The live view brings its own h1. */}
      {live ? null : <h1 className="sr-only">Mappa della mobilità: velocità programmate del trasporto pubblico</h1>}
      {/*
        The explorer stays laid out at full size while the live view covers it:
        display:none would shrink its viewport to 0×0 and its camera to NaN,
        leaving a blank map on return. Hidden visually, inert for keyboard and
        assistive tech; city and filters are kept.
      */}
      <iframe
        id="mobilita-viewer"
        className={styles.viewerFrame}
        title="Esplora velocità programmate GTFS per città e rete"
        src={explorerSrc}
        data-covered={live ? "true" : undefined}
        aria-hidden={live ? true : undefined}
        inert={live}
      />
      {live ? (
        <div className={styles.liveView} data-live-view="">
          <RomaLiveMap />
        </div>
      ) : null}
    </div>
  );
}
