"use client";

import Image from "next/image";
import type { Map as MapLibreMap, Marker } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import "maplibre-gl/dist/maplibre-gl.css";

import { basemapStyle } from "@/app/mappe/mobilita/_live/map-style";
import type { RadarCaso } from "@/lib/controlli-radar-anomalie";
import { longDate } from "@/lib/format";
import { getTheme, subscribeToTheme } from "@/lib/theme";

import { enteBreve, euro } from "./formato";
import styles from "./radar-anomalie.module.css";

const ITALIA: [[number, number], [number, number]] = [[6.4, 39.6], [17.2, 47]];
const ZOOM = { indirizzo: 16.5, via: 15.5, comune: 12.5 } as const;
const PRECISIONE = {
  indirizzo: "Il punto è all'indirizzo della sede.",
  via: "Il punto è sulla via, non sul numero civico.",
  comune: "Conosciamo solo il comune: il punto è al centro del paese.",
} as const;

const quando = (caso: RadarCaso) => `Nel ${caso.anni.join(" e ")}`;

function Storia({ caso }: { caso: RadarCaso }) {
  const max = Math.max(...caso.storia.map((s) => s.valore));
  return (
    <figure className={styles.storia}>
      <div
        className={styles.colonnine}
        role="img"
        aria-label={`Contratti pubblici dal 2007 al 2025. Anno migliore prima: ${euro(caso.prima)}. ${quando(caso)}: ${euro(caso.valore)}. Anno migliore dopo: ${euro(caso.dopo)}.`}
      >
        {caso.storia.map((s) => (
          <span key={s.anno} data-salto={caso.anni.includes(s.anno) || undefined} title={`${s.anno}: ${euro(s.valore)}`}>
            <i style={{ height: s.valore > 0 ? `max(3px, ${(100 * s.valore) / max}%)` : "0" }} />
          </span>
        ))}
      </div>
      <div className={styles.asse} aria-hidden="true">
        <span>2007</span>
        <span>2025</span>
      </div>
    </figure>
  );
}

export function CasiMappa({ casi }: { casi: readonly RadarCaso[] }) {
  const contenitore = useRef<HTMLDivElement>(null);
  const mappa = useRef<MapLibreMap | null>(null);
  const segni = useRef<Marker[]>([]);
  const [scelto, setScelto] = useState(0);
  /** La scelta può arrivare prima che la mappa sia pronta. */
  const attuale = useRef(0);
  const [vicino, setVicino] = useState(false);
  const [errore, setErrore] = useState(false);
  const caso = casi[scelto];

  useEffect(() => {
    let chiuso = false;
    let timer = 0;
    let lascia = () => {};
    import("maplibre-gl")
      .then((gl) => {
        if (chiuso || !contenitore.current) return;
        gl.setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href);
        const m = new gl.Map({
          container: contenitore.current,
          style: basemapStyle(getTheme()),
          bounds: ITALIA,
          fitBoundsOptions: { padding: 12 },
          maxZoom: 18,
          attributionControl: { compact: true },
          dragRotate: false,
          cooperativeGestures: true,
          locale: {
            "CooperativeGesturesHandler.WindowsHelpText": "Usa Ctrl e la rotellina per ingrandire",
            "CooperativeGesturesHandler.MacHelpText": "Usa ⌘ e la rotellina per ingrandire",
            "CooperativeGesturesHandler.MobileHelpText": "Usa due dita per muovere la mappa",
            "NavigationControl.ZoomIn": "Ingrandisci",
            "NavigationControl.ZoomOut": "Riduci",
          },
        });
        mappa.current = m;
        m.touchZoomRotate.disableRotation();
        m.addControl(new gl.NavigationControl({ showCompass: false }), "top-right");
        segni.current = casi.map((c, i) => {
          const el = document.createElement("button");
          el.type = "button";
          el.className = styles.segno;
          el.textContent = String(i + 1);
          el.addEventListener("click", () => setScelto(i));
          // L'elenco accanto offre le stesse scelte da tastiera, con i nomi.
          el.tabIndex = -1;
          const segno = new gl.Marker({ element: el }).setLngLat([c.sede.lon, c.sede.lat]).addTo(m);
          el.setAttribute("aria-label", c.nome);
          return segno;
        });
        segni.current[attuale.current]?.getElement().setAttribute("data-scelto", "");
        let pronta = false;
        m.on("load", () => { pronta = true; });
        // Una tessera mancata si recupera da sola: si segnala solo una mappa che non parte mai.
        m.on("error", () => {});
        timer = window.setTimeout(() => { if (!pronta && !chiuso) setErrore(true); }, 20_000);
        lascia = subscribeToTheme(() => m.setStyle(basemapStyle(getTheme())));
      })
      .catch(() => { if (!chiuso) setErrore(true); });
    return () => {
      chiuso = true;
      window.clearTimeout(timer);
      lascia();
      mappa.current?.remove();
      mappa.current = null;
    };
  }, [casi]);

  useEffect(() => {
    attuale.current = scelto;
    segni.current.forEach((s, i) => s.getElement().toggleAttribute("data-scelto", i === scelto));
    const m = mappa.current;
    if (!m) return;
    const subito = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const { sede } = casi[scelto];
    if (vicino) m.flyTo({ center: [sede.lon, sede.lat], zoom: ZOOM[sede.precisione], ...(subito ? { duration: 0 } : {}) });
    else m.fitBounds(ITALIA, { padding: 12, ...(subito ? { duration: 0 } : {}) });
  }, [casi, scelto, vicino]);

  return (
    <div className={styles.casi}>
      <ol className={styles.elenco} aria-label="Scegli un'impresa">
        {casi.map((c, i) => (
          <li key={c.nome}>
            <button type="button" aria-pressed={i === scelto} onClick={() => setScelto(i)}>
              <span className={styles.numero} aria-hidden="true">{i + 1}</span>
              <span>{c.nome}</span>
              <strong>{euro(c.valore)}</strong>
            </button>
          </li>
        ))}
      </ol>

      <div className={styles.mappa}>
        <div ref={contenitore} className={styles.tela} role="region" aria-label="Mappa delle sedi" />
        {errore ? <p className={styles.errore} role="status">La mappa non si è caricata. Gli indirizzi sono nella scheda.</p> : null}
        <button type="button" className={`btn btn-secondary ${styles.zoom}`} onClick={() => setVicino((v) => !v)}>
          {vicino ? "Torna all'Italia" : "Vai alla sede"}
        </button>
      </div>

      <article className={styles.scheda} aria-live="polite">
        <h3>{caso.nome}</h3>
        <p className={styles.oggetto}>{caso.contratto.oggetto}</p>
        <dl className={styles.salto}>
          <div>
            <dt>Anno migliore prima</dt>
            <dd>{caso.prima === 0 ? "nessuno nel registro" : euro(caso.prima)}</dd>
          </div>
          <div data-salto>
            <dt>{quando(caso)}</dt>
            <dd>{euro(caso.valore)}</dd>
          </div>
          <div>
            <dt>Anno migliore dopo</dt>
            <dd>{caso.dopo === 0 ? "nessuno nel registro" : euro(caso.dopo)}</dd>
          </div>
        </dl>
        <Storia key={caso.nome} caso={caso} />
        <p>
          {caso.contesto.testo}{" "}
          <a href={caso.contesto.url} rel="noopener noreferrer" target="_blank">Fonte</a>
        </p>
        {caso.oggi || caso.immagini.length > 0 ? (
          <section className={styles.adesso}>
            <h4>Com&apos;è adesso</h4>
            {caso.oggi ? (
              <p>
                {caso.oggi.testo}{" "}
                <a href={caso.oggi.url} rel="noopener noreferrer" target="_blank">Fonte</a>
              </p>
            ) : null}
            {caso.immagini.length > 0 ? (
              <>
                <div className={styles.immagini} role="group" aria-label="Lo stesso posto in date diverse" tabIndex={0}>
                  {caso.immagini.map((i) => (
                    <figure key={i.src}>
                      <Image src={i.src} alt={`${i.testo}, dal satellite`} width={720} height={960} unoptimized />
                      <figcaption>
                        <strong>{longDate(i.data)}</strong>
                        {i.testo}
                      </figcaption>
                    </figure>
                  ))}
                </div>
                <p className={styles.nota}>
                  Contiene dati Copernicus Sentinel modificati. Ogni punto è largo 10 metri: si vedono le file, non le singole casette.
                </p>
              </>
            ) : null}
          </section>
        ) : null}
        <dl className={styles.dettagli}>
          <div>
            <dt>Chi compra</dt>
            <dd>{enteBreve(caso.contratto.ente)}</dd>
          </div>
          {caso.durata ? (
            <div>
              <dt>Quanto dura</dt>
              <dd>
                {caso.durata.testo}. <small>Fonte: {caso.durata.fonte}</small>
              </dd>
            </div>
          ) : null}
          <div>
            <dt>Offerte arrivate</dt>
            <dd>Una</dd>
          </div>
          <div>
            <dt>Sede</dt>
            <dd>
              {caso.sede.indirizzo}. {PRECISIONE[caso.sede.precisione]}{" "}
              <a
                href={`https://www.openstreetmap.org/?mlat=${caso.sede.lat}&mlon=${caso.sede.lon}#map=${Math.round(ZOOM[caso.sede.precisione])}/${caso.sede.lat}/${caso.sede.lon}`}
                rel="noopener noreferrer"
                target="_blank"
              >
                Apri in OpenStreetMap
              </a>
              {caso.sede.precisione === "indirizzo" ? (
                <>
                  {" "}o{" "}
                  <a
                    href={`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${caso.sede.lat},${caso.sede.lon}`}
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    guarda la strada su Street View
                  </a>
                </>
              ) : null}
              <small>Indirizzo: {caso.sede.fonte}</small>
            </dd>
          </div>
          <div>
            <dt>Dipendenti</dt>
            <dd>
              {caso.dimensione ? (
                <>
                  {caso.dimensione.testo} <small>Fonte: {caso.dimensione.fonte}</small>
                </>
              ) : (
                "Non trovati in fonti aperte"
              )}
            </dd>
          </div>
          <div>
            <dt>Verifica</dt>
            <dd>
              CIG {caso.contratto.cig}, aggiudicato il {caso.contratto.data}.{" "}
              <a href={`https://ted.europa.eu/it/notice/-/detail/${caso.avvisoUe}`} rel="noopener noreferrer" target="_blank">
                Avviso sulla Gazzetta europea
              </a>
            </dd>
          </div>
        </dl>
      </article>
    </div>
  );
}
