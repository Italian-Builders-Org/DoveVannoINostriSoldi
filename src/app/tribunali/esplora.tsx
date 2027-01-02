"use client";

import { useEffect, useId, useRef, useState, type PointerEvent } from "react";

import dossier from "@/components/dossier/dossier.module.css";
import { numero, uno } from "@/components/dossier/formato";
import { useFile } from "@/components/dossier/usa-file";
import { Andamento, conSegno } from "@/components/economia/grafici";
import { ITALY_REGIONS_VIEWBOX, italyRegionGeometry } from "@/data/generated/italy-regions";
import type { RigaUfficio, SchedaUfficio } from "@/lib/tribunali-contract";
import { CLASSI_GIORNI, SCELTA_INIZIALE, aperti, cambio, cerca, classe, giorni, ordina, posto, valore, type Colonna, type Lettura, type Scelta } from "@/lib/tribunali-elenco";

import styles from "./tribunali.module.css";
import { useItalianSearch } from "@/lib/i18n/use-italian-search";

const [, , W, H] = ITALY_REGIONS_VIEWBOX.split(" ").map(Number);
const ANNI = ["2019", "2020", "2021", "2022", "2023", "2024", "2025", "2026"];
const PASSO = 10, VICINO = 24;
const TIPO = { tribunale: "Tribunale", appello: "Corte d'appello" } as const;
const gg = (n: number | null) => (n === null ? "n.d." : `${numero(n)} giorni`);
const raggio = (n: number) => 3.2 + Math.sqrt(n / 1e5) * 17;
const LEGENDA: Record<Lettura, readonly string[]> = {
  giorni: CLASSI_GIORNI.map((da, i) => (i === 0 ? `meno di ${CLASSI_GIORNI[1]}` : i === CLASSI_GIORNI.length - 1 ? `${da} e oltre` : `${da}-${CLASSI_GIORNI[i + 1] - 1}`)),
  cambio: ["in calo di oltre il 40%", "in calo dal 10 al 40%", "quasi uguale", "in aumento dal 10 al 40%", "in aumento del 40% e oltre"],
};
const COLONNE: readonly (readonly [Colonna, string])[] = [["nome", "Ufficio"], ["giorni", "Giorni"], ["cambio", "Dal 2019"], ["aperti", "Cause aperte"]];

function Scelte<T extends string>({ nome, voci, valore: attivo, cambia }: Readonly<{ nome: string; voci: readonly (readonly [T, string])[]; valore: T; cambia: (v: T) => void }>) {
  return (
    <div className="segmented" role="group" aria-label={nome}>
      {voci.map(([id, testo]) => <button key={id} type="button" aria-pressed={id === attivo} onClick={() => cambia(id)}>{testo}</button>)}
    </div>
  );
}

function Scheda({ u, scelta, italia, posizione, dati }: Readonly<{ u: RigaUfficio; scelta: Scelta; italia: number | null; posizione: ReturnType<typeof posto>; dati: SchedaUfficio | null }>) {
  const ora = giorni(u, scelta), var2019 = cambio(u, scelta), civile = scelta.materia === "civile", m = dati?.[scelta.materia];
  const prima = u[scelta.materia].giorni[0];
  const vecchie = dati?.civile.vecchie.at(-1), obiettivo = dati?.civile.obiettivo, f = dati?.flussi, durata = dati?.durata;
  return (
    <div className={styles.scheda} data-scheda={u.id}>
      <p className={styles.tipo}>{TIPO[u.tipo]}</p>
      <h3>{u.nome}</h3>
      {u.nome !== u.distretto && <p className={styles.distretto}>Distretto di {u.distretto}</p>}
      <p className={styles.cifra} data-giorni>{ora === null ? "Nessuna causa chiusa" : gg(ora)}</p>
      <p data-confronto>
        {civile ? "Cause civili" : "Processi penali"}, {scelta.anno === "2025" ? "2025" : "gennaio-giugno 2026"}.
        {prima !== null && var2019 !== null && <> Nel 2019 erano {numero(prima)} ({conSegno(var2019)}).</>}
        {italia !== null && <> Italia: {numero(italia)}.</>}
        {posizione && <> È al posto {posizione[0]} su {posizione[1]}, dal più rapido.</>}
      </p>
      {m ? (
        <>
          <div className={styles.semestre}><Andamento basso etichetta={`${u.nome}, giorni`} scrivi={(n) => numero(n)} punti={ANNI.map((anno, i) => ({ id: anno, nome: anno === "2026" ? "Gennaio-giugno 2026" : anno, sotto: anno === "2026" ? "giu 26" : anno, valore: m.giorni[i] }))} /></div>
          <dl className={styles.voci}>
            <div><dt>{civile ? "Cause aperte" : "Processi aperti"} a giugno 2026</dt><dd>{numero(m.aperti[7])}<small>{numero(m.aperti[0])} a fine 2019</small></dd></div>
            {civile && vecchie !== null && vecchie !== undefined && <div><dt>Aperte da più di {u.tipo === "tribunale" ? "tre" : "due"} anni</dt><dd>{numero(vecchie)}<small>{numero(dati!.civile.vecchie[0]!)} a fine 2019</small></dd></div>}
            {civile && obiettivo && <div><dt>Cause del {u.tipo === "tribunale" ? "2017" : "2018"}-2022 già chiuse</dt><dd>{uno(100 * (1 - obiettivo[1] / obiettivo[0]))}%<small>obiettivo 90%, ne restano {numero(obiettivo[1])}</small></dd></div>}
            {civile && f && <div><dt>Cause arrivate e chiuse nel 2025</dt><dd>{numero(f.arrivate.at(-1)!)} e {numero(f.chiuse.at(-1)!)}<small>{f.mancanti.at(-1) ? `manca il dato di ${f.mancanti.at(-1) === 1 ? "un mese" : `${f.mancanti.at(-1)} mesi`} per una materia` : "liti civili, lavoro e previdenza"}</small></dd></div>}
            {civile && durata && <div><dt>Durata media delle cause ordinarie chiuse nel 2025</dt><dd>{gg(durata.at(-1)!)}<small>{numero(durata.at(-2)!)} nel 2024, {numero(durata[5])} nel 2019</small></dd></div>}
          </dl>
        </>
      ) : null}
    </div>
  );
}

type Props = Readonly<{ uffici: readonly RigaUfficio[]; prima: SchedaUfficio; italia: Readonly<Record<string, readonly (number | null)[]>> }>;

/** Map, office sheet and list share one set of choices. The page sends one sheet; the others arrive when an office is opened. */
export function Esplora({ uffici, prima, italia }: Props) {
  const id = useId();
  const [scelta, setScelta] = useState<Scelta>(SCELTA_INIZIALE);
  const [aperto, setAperto] = useState(prima.id);
  const [vicino, setVicino] = useState<string | null>(null);
  const inItalian = useItalianSearch("places");
  const [testo, setTesto] = useState("");
  const [ordine, setOrdine] = useState<{ colonna: Colonna; crescente: boolean }>({ colonna: "giorni", crescente: false });
  const [tutti, setTutti] = useState(false);
  const svg = useRef<SVGSVGElement>(null), pannello = useRef<HTMLDivElement>(null);
  const { dati, errore, riprova } = useFile<readonly SchedaUfficio[]>("/tribunali/uffici", aperto !== prima.id);

  // The address keeps the open office, so that a page can be shared.
  useEffect(() => {
    const chiesto = new URLSearchParams(window.location.search).get("ufficio");
    const u = uffici.find((x) => x.id === chiesto);
    if (!u) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address is known only in the browser
    setAperto(u.id);
    setScelta((s) => ({ ...s, tipo: u.tipo }));
  }, [uffici]);

  const elenco = uffici.filter((u) => u.tipo === scelta.tipo);
  const u = uffici.find((x) => x.id === aperto)!;
  const scheda = aperto === prima.id ? prima : dati?.find((d) => d.id === aperto) ?? null;
  const media = italia[`${scelta.tipo}-${scelta.materia}`][scelta.anno === "2025" ? 6 : 7];
  const sullaMappa = [...elenco].sort((a, b) => aperti(b, scelta) - aperti(a, scelta));
  const righe = ordina(cerca(elenco, inItalian(testo)), scelta, ordine.colonna, ordine.crescente);
  const trovati = testo.trim() ? cerca(uffici, inItalian(testo)).slice(0, 6) : [];
  const segnalato = elenco.find((x) => x.id === vicino);

  const apri = (scelto: RigaUfficio, vai = false) => {
    setAperto(scelto.id);
    if (scelto.tipo !== scelta.tipo) setScelta({ ...scelta, tipo: scelto.tipo });
    window.history.replaceState(null, "", `?ufficio=${scelto.id}`);
    if (vai || window.matchMedia("(max-width: 960px)").matches) pannello.current?.scrollIntoView({ block: "nearest" });
  };
  const cambia = (parte: Partial<Scelta>) => {
    const nuova = { ...scelta, ...parte };
    setScelta(nuova);
    if (parte.tipo && u.tipo !== parte.tipo) apriTipo(parte.tipo);
  };
  // The same city often has both offices: Roma stays Roma.
  const apriTipo = (tipo: RigaUfficio["tipo"]) => {
    const altro = uffici.find((x) => x.tipo === tipo && x.nome === u.nome) ?? uffici.find((x) => x.tipo === tipo && x.nome === u.distretto) ?? uffici.find((x) => x.tipo === tipo)!;
    setAperto(altro.id);
    window.history.replaceState(null, "", `?ufficio=${altro.id}`);
  };
  /** Circles can be a few pixels wide: the nearest one within reach answers. */
  const piuVicino = (event: PointerEvent<SVGSVGElement>) => {
    const box = svg.current!.getBoundingClientRect(), scala = box.width / W;
    let trovato: RigaUfficio | null = null, distanza = VICINO;
    for (const x of elenco) {
      const d = Math.hypot(box.left + x.x * scala - event.clientX, box.top + x.y * scala - event.clientY);
      if (d < distanza) { distanza = d; trovato = x; }
    }
    return trovato;
  };
  const mostra = (x: RigaUfficio) => { const v = valore(x, scelta); return v === null ? "n.d." : scelta.lettura === "giorni" ? gg(v) : conSegno(v); };
  const aperte = scelta.materia === "civile" ? "Cause aperte" : "Processi aperti";
  const nomeTipo = scelta.tipo === "tribunale" ? "tribunali" : "corti d'appello";

  return (
    <div data-esplora>
      <div className={styles.scelte}>
        <Scelte nome="Tipo di ufficio" voci={[["tribunale", "Tribunali"], ["appello", "Corti d'appello"]]} valore={scelta.tipo} cambia={(tipo) => cambia({ tipo })} />
        <Scelte nome="Materia" voci={[["civile", "Civile"], ["penale", "Penale"]]} valore={scelta.materia} cambia={(materia) => cambia({ materia })} />
        <Scelte nome="Periodo" voci={[["2025", "2025"], ["2026-S1", "Gennaio-giugno 2026"]]} valore={scelta.anno} cambia={(anno) => cambia({ anno })} />
      </div>
      <div className={styles.griglia}>
        <figure className={styles.mappa}>
          <Scelte nome="Che cosa mostra la mappa" voci={[["giorni", "Giorni"], ["cambio", "Cambio dal 2019"]]} valore={scelta.lettura} cambia={(lettura) => cambia({ lettura })} />
          <div className={styles.disegno}>
          <svg ref={svg} viewBox={ITALY_REGIONS_VIEWBOX} aria-hidden="true"
            onPointerMove={(e) => { if (e.pointerType === "mouse") setVicino(piuVicino(e)?.id ?? null); }} onPointerLeave={() => setVicino(null)}
            onClick={(e) => { const x = piuVicino(e as unknown as PointerEvent<SVGSVGElement>); if (x) apri(x); }}>
            {italyRegionGeometry.map(({ code, path }) => <path key={code} d={path} className={styles.regione} />)}
            {sullaMappa.map((x) => <circle key={x.id} data-ufficio={x.id} cx={x.x} cy={x.y} r={raggio(aperti(x, scelta))} data-lettura={scelta.lettura} data-classe={classe(valore(x, scelta), scelta.lettura)} className={styles.punto} />)}
            {[u, segnalato].map((x, n) => x && x.tipo === scelta.tipo && <circle key={n ? "vicino" : "aperto"} cx={x.x} cy={x.y} r={raggio(aperti(x, scelta)) + 2} className={n ? styles.vicino : styles.aperto} />)}
          </svg>
          {segnalato && <p className={styles.nota} style={{ left: `${(100 * segnalato.x) / W}%`, top: `${(100 * segnalato.y) / H}%` }} data-lato={segnalato.x > W / 2 ? "sinistra" : "destra"}><strong>{segnalato.nome}</strong>{mostra(segnalato)}</p>}
          </div>
          <figcaption>
            <ul className={styles.legenda} aria-label={scelta.lettura === "giorni" ? "Giorni" : "Cambio dei giorni dal 2019"}>
              {LEGENDA[scelta.lettura].map((nome, i) => <li key={nome}><i data-lettura={scelta.lettura} data-classe={i + 1} aria-hidden="true" />{nome}</li>)}
            </ul>
            <p>{scelta.lettura === "giorni" ? "Giorni." : "Cambio dei giorni dal 2019."} Un cerchio più grande indica più {aperte.toLowerCase()}.</p>
          </figcaption>
        </figure>
        <div className={styles.lato}>
          <div className={styles.ricerca} role="search">
            <label htmlFor={`${id}q`}>Cerca un tribunale o una corte d&apos;appello</label>
            <input id={`${id}q`} type="search" value={testo} maxLength={60} placeholder="Per esempio Bari" autoComplete="off" onChange={(e) => setTesto(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && trovati[0]) { apri(trovati[0]); setTesto(""); } }} />
            {testo.trim() && (trovati.length ? (
              <ul>{trovati.map((x) => <li key={x.id}><button type="button" onClick={() => { apri(x); setTesto(""); }}>{x.nome}<small>{TIPO[x.tipo]}</small></button></li>)}</ul>
            ) : <p>Nessun ufficio con questo nome.</p>)}
          </div>
          <div ref={pannello} className={styles.pannello} aria-live="polite">
            <Scheda u={u} scelta={scelta} italia={media} posizione={posto(uffici, u, scelta)} dati={scheda} />
            {!scheda && (errore
              ? <p>Il resto dei dati non è arrivato. <button type="button" className={dossier.testo} onClick={riprova}>Riprova</button></p>
              : <p>Carico il resto dei dati…</p>)}
          </div>
        </div>
      </div>
      <h3 id={`${id}t`}>Tutti {scelta.tipo === "tribunale" ? "i tribunali" : "le corti d'appello"}</h3>
      <p className={dossier.nota} role="status">{testo.trim() ? `${righe.length} ${nomeTipo} con «${testo.trim()}»` : `${elenco.length} ${nomeTipo}, ${scelta.materia === "civile" ? "cause civili" : "processi penali"}, ${scelta.anno === "2025" ? "2025" : "gennaio-giugno 2026"}`}. Scegli il titolo di una colonna per cambiare l&apos;ordine.</p>
      {righe.length > 0 && (
        <div className="table-scroll" role="region" aria-labelledby={`${id}t`} tabIndex={0}>
          <table className={`table ${styles.elenco}`}>
            <thead><tr>{COLONNE.map(([colonna, nome]) => {
              const attiva = ordine.colonna === colonna;
              return <th key={colonna} scope="col" className={colonna === "nome" ? undefined : "num"} aria-sort={attiva ? (ordine.crescente ? "ascending" : "descending") : "none"}><button type="button" onClick={() => { setOrdine({ colonna, crescente: attiva ? !ordine.crescente : colonna === "nome" }); }}>{colonna === "aperti" ? aperte : nome}<span aria-hidden="true">{attiva ? (ordine.crescente ? "↑" : "↓") : "↕"}</span></button></th>;
            })}</tr></thead>
            <tbody>
              {(tutti ? righe : righe.slice(0, PASSO)).map((x) => {
                const g = giorni(x, scelta), c = cambio(x, scelta);
                return (
                  <tr key={x.id} data-riga={x.id}>
                    <th scope="row"><button type="button" aria-label={`Apri la scheda di ${x.nome}`} aria-pressed={x.id === aperto} onClick={() => apri(x, true)}>{x.nome}</button></th>
                    <td className="num">{g === null ? "n.d." : numero(g)}</td><td className="num">{c === null ? "n.d." : conSegno(c)}</td><td className="num">{numero(aperti(x, scelta))}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {righe.length > PASSO && <button type="button" className={dossier.altre} aria-expanded={tutti} onClick={() => setTutti(!tutti)}>{tutti ? `Mostra solo i primi ${PASSO}` : `Mostra tutti: ${righe.length} ${nomeTipo}`}</button>}
    </div>
  );
}
