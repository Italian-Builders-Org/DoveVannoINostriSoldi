"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";

import { Icon } from "@/components/icons";

import s from "./appalti.module.css";

/**
 * Barra di ricerca fissa e pannello dei filtri. Un solo modulo GET: i campi arrivano già
 * scritti dal server e qui si aggiungono soltanto apertura, chiusura e indirizzi puliti.
 */
export function Comandi({ azione, barra, attivi, azzera, children }: { azione: string; barra: ReactNode; attivi: number; azzera: string; children: ReactNode }) {
  const router = useRouter();
  const foglio = useRef<HTMLDialogElement>(null);
  const [attesa, avvia] = useTransition();
  const chiudi = () => foglio.current?.close();

  function invia(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const p = new URLSearchParams();
    for (const [k, v] of new FormData(e.currentTarget)) if (typeof v === "string" && v.trim()) p.set(k, v.trim());
    chiudi();
    (document.activeElement as HTMLElement | null)?.blur();
    const q = p.toString();
    avvia(() => router.push(q ? `${azione}?${q}` : azione));
  }

  return (
    <form className={s.comandi} action={azione} method="get" role="search" aria-label="Cerca negli appalti" onSubmit={invia} data-attesa={attesa ? "" : undefined} aria-busy={attesa}>
      {barra}
      <button type="button" className={s.apriFiltri} aria-haspopup="dialog" onClick={() => foglio.current?.showModal()}>
        <Icon name="filter" size={20} />
        Filtri{attivi ? <b>{attivi}<span className="sr-only"> attivi</span></b> : null}
      </button>
      <dialog ref={foglio} className={s.foglio} aria-labelledby="filtri-t" onClick={(e) => { if (e.target === foglio.current) chiudi(); }}>
        <div className={s.foglioDentro}>
          <div className={s.foglioTesta}>
            <h2 id="filtri-t">Filtri</h2>
            <button type="button" onClick={chiudi} aria-label="Chiudi i filtri">
              <Icon name="close" size={22} />
            </button>
          </div>
          <div className={s.foglioCorpo}>{children}</div>
          <div className={s.foglioPiede}>
            <a className="btn btn-secondary" href={azzera} onClick={(e) => { e.preventDefault(); chiudi(); avvia(() => router.push(azzera)); }}>Azzera</a>
            <button type="submit" className="btn btn-primary">Mostra i risultati</button>
          </div>
        </div>
      </dialog>
      <span className="sr-only" role="status">{attesa ? "Ricerca in corso" : ""}</span>
    </form>
  );
}

/** Sul telefono la scheda attiva può stare fuori dallo schermo. */
export function SchedaInVista() {
  const qui = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const nav = qui.current?.parentElement, a = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (nav && a && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = a.offsetLeft - (nav.clientWidth - a.offsetWidth) / 2;
  }, []);
  return <span ref={qui} hidden />;
}

const Mappa = dynamic(() => import("./mappa"), { ssr: false, loading: () => <div className={s.mappaVuota} /> });

/** La geometria delle Regioni si scarica solo quando la mappa sta per comparire. */
export function MappaPigra({ voci }: { voci: { nome: string; valore: number; testo: string; href: string | null }[] }) {
  const posto = useRef<HTMLDivElement>(null);
  const [vicina, setVicina] = useState(false);
  useEffect(() => {
    const el = posto.current;
    if (!el) return;
    const o = new IntersectionObserver(([v]) => { if (v.isIntersecting) { setVicina(true); o.disconnect(); } }, { rootMargin: "300px" });
    o.observe(el);
    return () => o.disconnect();
  }, []);
  return <div ref={posto}>{vicina ? <Mappa voci={voci} /> : <div className={s.mappaVuota} />}</div>;
}
