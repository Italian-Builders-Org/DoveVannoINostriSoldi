"use client";

import { useEffect, useRef, useState } from "react";

import { numero, uno } from "@/components/dossier/formato";
import { EUROPE_VIEWBOX, europeAround, europeCountries } from "@/data/generated/europe-countries";
import { classe, classifica, massimo, ospitaUffici, saldo, valore, SOGLIE, type Misura, type Scelta } from "@/lib/unione-europea-confronto";
import type { SeriePaese } from "@/lib/unione-europea-contract";
import { conSegno, saldoScritto, somma } from "@/lib/unione-europea-formato";

import styles from "./unione-europea.module.css";

const [, , W, H] = EUROPE_VIEWBOX.split(" ").map(Number);
const MISURE: readonly (readonly [Misura, string])[] = [["milioni", "In euro"], ["abitante", "Per abitante"], ["reddito", "Sul reddito nazionale"]];
/** Drawn too small to be seen or tapped: they get a dot. */
const PUNTINI = new Set(["MT", "LU", "CY"]);

const due = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const meno = (testo: string) => testo.replace("-", "−");
function scrivi(n: number, misura: Misura): string {
  if (misura === "milioni") return saldoScritto(n);
  return conSegno(meno(misura === "abitante" ? `${numero(n)} €` : `${due.format(n)}%`), n);
}
function soglia(n: number, misura: Misura): string {
  return misura === "milioni" ? somma(n) : misura === "abitante" ? `${numero(n)} €` : `${uno(n).replace(",0", "")}%`.replace("0,3%", "0,25%");
}

function Legenda({ misura }: Readonly<{ misura: Misura }>) {
  const [a, b] = SOGLIE[misura].map((n) => soglia(n, misura));
  const passi = [`oltre ${b}`, `da ${a} a ${b}`, `meno di ${a}`];
  return (
    <div className={styles.legenda}>
      <div><strong>Versa di più</strong><ul>{passi.map((testo, i) => <li key={testo}><i data-classe={i - 3} aria-hidden="true" />{testo}</li>)}</ul></div>
      <div><strong>Riceve di più</strong><ul>{[...passi].reverse().map((testo, i) => <li key={testo}><i data-classe={i + 1} aria-hidden="true" />{testo}</li>)}</ul></div>
    </div>
  );
}

function Scheda({ p, scelta, anno, posto, quanti }: Readonly<{ p: SeriePaese; scelta: Scelta; anno: number; posto: number; quanti: number }>) {
  const i = scelta.indice, versato = p.versato[i], ricevuto = p.ricevuto[i];
  if (versato === null || ricevuto === null) return <div className={styles.scheda} data-scheda={p.id}><h3>{p.nome}</h3><p>Nel {anno} non faceva parte dell&apos;Unione europea.</p></div>;
  const n = saldo(p, scelta)!, ngeu = p.ngeu[i], abitanti = p.abitanti[i]!;
  return (
    <div className={styles.scheda} data-scheda={p.id}>
      <h3>{p.nome}</h3>
      <p className={styles.cifra} data-saldo>{scrivi(valore(p, scelta)!, scelta.misura)}</p>
      <p>Saldo del {anno}{scelta.ngeu && ngeu !== null ? ", con Next Generation EU" : ""}. {n < 0 ? "Versa più di quanto riceve" : "Riceve più di quanto versa"}. Posto {posto} su {quanti}, partendo da chi versa di più rispetto a quanto riceve.</p>
      <dl>
        <div><dt>Versati</dt><dd>{somma(versato)}<small>{numero((versato * 1e6) / abitanti)} € per abitante</small></dd></div>
        <div><dt>Ricevuti</dt><dd>{somma(ricevuto)}<small>{numero((ricevuto * 1e6) / abitanti)} € per abitante</small></dd></div>
        {ospitaUffici(p.id) && <div><dt>Di cui per gli uffici europei</dt><dd>{somma(p.uffici[i]!)}<small>stipendi, sedi e pensioni</small></dd></div>}
        {ngeu !== null && <div><dt>Sovvenzioni Next Generation EU</dt><dd>{somma(ngeu)}</dd></div>}
      </dl>
    </div>
  );
}

/** Map, card and ranking read the same year and the same measure. */
export function Confronto({ anni, serie }: Readonly<{ anni: readonly number[]; serie: readonly SeriePaese[] }>) {
  const [scelta, setScelta] = useState<Scelta>({ indice: anni.length - 1, misura: "milioni", ngeu: false });
  const [aperto, setAperto] = useState("IT");
  const [vicino, setVicino] = useState<string | null>(null);
  const scheda = useRef<HTMLDivElement>(null);
  const anno = anni[scelta.indice], conNgeu = serie.some((p) => p.ngeu[scelta.indice] !== null);
  const righe = classifica(serie, scelta), scala = massimo(righe);
  const p = serie.find((x) => x.id === aperto)!, posto = righe.findIndex((r) => r.p.id === aperto) + 1;
  const segnalato = vicino ? serie.find((x) => x.id === vicino) : undefined, dove = europeCountries.find((c) => c.id === vicino);

  // The address keeps the open State, so that the page can be shared.
  useEffect(() => {
    const chiesto = new URLSearchParams(window.location.search).get("paese")?.toUpperCase();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address is known only in the browser
    if (serie.some((x) => x.id === chiesto)) setAperto(chiesto!);
  }, [serie]);

  const apri = (id: string) => {
    setAperto(id);
    const url = new URL(window.location.href);
    url.searchParams.set("paese", id);
    window.history.replaceState(null, "", url);
    if (window.matchMedia("(max-width: 960px)").matches) scheda.current?.scrollIntoView({ block: "nearest" });
  };
  const colore = (x: SeriePaese) => classe(valore(x, scelta), scelta.misura) ?? undefined;

  return (
    <div data-confronto>
      <div className={styles.scelte}>
        <div className="segmented" role="group" aria-label="Misura">
          {MISURE.map(([id, nome]) => <button key={id} type="button" aria-pressed={id === scelta.misura} onClick={() => setScelta({ ...scelta, misura: id })}>{nome}</button>)}
        </div>
        <label className={styles.spunta} data-spento={!conNgeu || undefined}>
          <input type="checkbox" checked={scelta.ngeu} disabled={!conNgeu} onChange={(event) => setScelta({ ...scelta, ngeu: event.target.checked })} />
          <span>Conta le sovvenzioni di Next Generation EU{!conNgeu && <small>dal 2021</small>}</span>
        </label>
        <label className={styles.anno}>
          <span>Anno <strong>{anno}</strong></span>
          <input type="range" min={0} max={anni.length - 1} step={1} value={scelta.indice} aria-valuetext={String(anno)} onChange={(event) => setScelta({ ...scelta, indice: Number(event.target.value) })} />
        </label>
      </div>
      <div className={styles.griglia}>
        <div className={styles.sinistra}>
          <figure className={styles.mappa}>
            <div>
              <svg viewBox={EUROPE_VIEWBOX} aria-hidden="true" onPointerLeave={() => setVicino(null)}>
                <path d={europeAround} className={styles.intorno} />
                {europeCountries.map((c) => {
                  const own = serie.find((x) => x.id === c.id)!, comune = { "data-paese": c.id, "data-classe": colore(own), onClick: () => apri(c.id), onPointerEnter: (e: { pointerType: string }) => { if (e.pointerType === "mouse") setVicino(c.id); } };
                  return <g key={c.id}><path d={c.path} className={styles.paese} {...comune} />{PUNTINI.has(c.id) && <circle cx={c.x} cy={c.y} r={7} className={styles.paese} {...comune} />}</g>;
                })}
                {europeCountries.filter((c) => c.id === aperto).map((c) => (PUNTINI.has(c.id) ? <circle key={c.id} cx={c.x} cy={c.y} r={9} className={styles.aperto} /> : <path key={c.id} d={c.path} className={styles.aperto} />))}
              </svg>
              {segnalato && dove && <p className={styles.etichetta} style={{ left: `${(100 * dove.x) / W}%`, top: `${(100 * dove.y) / H}%` }} data-lato={dove.x > W / 2 ? "sinistra" : "destra"}><strong>{segnalato.nome}</strong>{valore(segnalato, scelta) === null ? "fuori dall'Unione" : scrivi(valore(segnalato, scelta)!, scelta.misura)}</p>}
            </div>
            <figcaption><Legenda misura={scelta.misura} />{righe.length < serie.length && <p className={styles.piccolo}>Senza colore i Paesi che nel {anno} non erano nell&apos;Unione.</p>}</figcaption>
          </figure>
          <div ref={scheda} className={styles.ancora} aria-live="polite"><Scheda p={p} scelta={scelta} anno={anno} posto={posto} quanti={righe.length} /></div>
        </div>
        <div className={styles.destra}>
          <h3>Saldo di ogni Paese, {anno}</h3>
          <ol className={styles.classifica} data-classifica>
            {righe.map((r) => {
              const quota = Math.min(1, Math.abs(r.valore) / scala), tagliata = Math.abs(r.valore) > scala;
              return (
                <li key={r.p.id} data-riga={r.p.id}>
                  <button type="button" aria-pressed={r.p.id === aperto} onClick={() => apri(r.p.id)}>
                    <span>{r.p.nome}{ospitaUffici(r.p.id) && <sup aria-hidden="true">*</sup>}</span>
                    <i aria-hidden="true"><b data-segno={r.valore < 0 ? "meno" : "più"} data-tagliata={tagliata || undefined} style={{ width: `${quota * 50}%` }} /></i>
                    <strong>{scrivi(r.valore, scelta.misura)}</strong>
                  </button>
                </li>
              );
            })}
          </ol>
          <p className={styles.piccolo}>* Belgio e Lussemburgo ospitano gli uffici dell&apos;Unione: stipendi e sedi contano come soldi ricevuti.</p>
          {righe.some((r) => Math.abs(r.valore) > scala) && <p className={styles.piccolo} data-sfumata>Una barra sfumata esce dalla scala.</p>}
        </div>
      </div>
    </div>
  );
}
