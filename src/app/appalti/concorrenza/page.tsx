import { Rimando } from "@/components/dvns-appalti/rimando";
import { publicPageMetadata } from "@/lib/page-metadata";
import Link from "next/link";

import {
  filterIndicatori,
  findIndicatore,
  formatIndicatoreValore,
  type AppaltiConcorrenzaData,
  type AppaltiConcorrenzaFonte,
  type AppaltiConcorrenzaIndicatore,
} from "@/lib/appalti-concorrenza";
import { tryLoadAppaltiConcorrenza } from "@/lib/appalti-concorrenza-store";
import { SALTI_FONTE } from "@/lib/controlli-radar-anomalie";
import { integer, longDate } from "@/lib/format";

import base from "../appalti.module.css";
import { ScrollRegion } from "../scroll-region";
import styles from "./concorrenza.module.css";
import { OffertaUnicaPanel } from "./offerta-unica-section";
import { AffidamentiSenzaGaraPanel, InEvidenzaPanel, SubappaltiPanel } from "./senza-gara-section";

const PAGE_PATH = "/appalti/concorrenza";

export const metadata = publicPageMetadata({
  path: "/appalti/concorrenza",
  title: "Concorrenza nelle gare pubbliche",
  description:
    "Quante imprese partecipano alle gare pubbliche in Italia: rapporto ANAC gennaio-aprile 2026, Single Market Scoreboard 2024 e avvisi TED sopra soglia UE 2024-2026.",
  alternates: { canonical: PAGE_PATH },
});

export const dynamic = "force-dynamic";

const ANAC = "anac_rapporto_q1_2026";
const ANAC_PERIODO = "2026-Q1";
const SMS = "sms_2024";
const TED = "ted_aggiudicazioni";
const TED_PERIODO = "2024-2026";
const BANDI = "ted_bandi_2025";
const NATURE = ["Lavori", "Servizi", "Forniture"] as const;

type Rows = readonly AppaltiConcorrenzaIndicatore[];

function cell(row: AppaltiConcorrenzaIndicatore | undefined): string {
  return row ? formatIndicatoreValore(row) : "n.d.";
}

function base0(row: AppaltiConcorrenzaIndicatore | undefined): string {
  return row?.nBase ? integer(row.nBase) : "n.d.";
}

function fonteById(data: AppaltiConcorrenzaData, id: string): AppaltiConcorrenzaFonte | undefined {
  return data.fonti.find((fonte) => fonte.id === id);
}

/** Barra orizzontale nello stile di /appalti: etichetta, valore a destra, traccia sotto. */
function Bar({
  label,
  value,
  note,
  share,
  rank,
}: {
  label: string;
  value: string;
  note?: string;
  share: number;
  rank?: string;
}) {
  const width = Math.max(0, Math.min(100, share));
  return (
    <li>
      <div className={base.barMeta}>
        <span>{label}</span>
        <strong>
          {value}
          {note ? <small> · {note}</small> : null}
        </strong>
      </div>
      <div className={base.barTrack} aria-hidden="true">
        <i style={{ width: `${width}%` }} />
      </div>
      {rank ? <span className={base.barRank}>{rank}</span> : null}
    </li>
  );
}

function Headline({ rows }: { rows: Rows }) {
  const q = { fonteId: ANAC, periodo: ANAC_PERIODO, dimensione: "numero_partecipanti" };
  const uno = findIndicatore(rows, { ...q, indicatore: "procedure_per_numero_partecipanti_quota", categoria: "1" });
  const tre = findIndicatore(rows, {
    ...q,
    indicatore: "procedure_per_numero_partecipanti_quota_cumulata",
    categoria: "3",
  });
  const tot = { fonteId: ANAC, periodo: ANAC_PERIODO, dimensione: "totale", categoria: "Tutte" };
  const mediana = findIndicatore(rows, { ...tot, indicatore: "partecipanti_mediana" });
  const media = findIndicatore(rows, { ...tot, indicatore: "partecipanti_media" });

  return (
    <section className="stat-strip" aria-label="Numeri principali ANAC, gennaio-aprile 2026">
      <div>
        <span className="stat-label">Un solo partecipante</span>
        <span className="stat-value">{cell(uno)}</span>
        <span className="stat-note">ANAC, gen-apr 2026: {base0(uno)} procedure con partecipanti registrati</span>
      </div>
      <div>
        <span className="stat-label">Tre partecipanti al massimo</span>
        <span className="stat-value">{cell(tre)}</span>
        <span className="stat-note">ANAC, gen-apr 2026: stesse procedure</span>
      </div>
      <div>
        <span className="stat-label">Mediana</span>
        <span className="stat-value">{cell(mediana)}</span>
        <span className="stat-note">ANAC, gen-apr 2026: partecipanti per procedura</span>
      </div>
      <div>
        <span className="stat-label">Media</span>
        <span className="stat-value">{cell(media)}</span>
        <span className="stat-note">ANAC, gen-apr 2026: alzata dalle gare di lavori con decine di offerenti</span>
      </div>
    </section>
  );
}

function Caveats({ data }: { data: AppaltiConcorrenzaData }) {
  const anac = fonteById(data, ANAC);
  const ted = fonteById(data, TED);
  return (
    <section className={`notice scope-notice ${base.readingNotice}`} aria-labelledby="cautele-title">
      <h2 id="cautele-title">Prima di leggere i numeri</h2>
      <ul className={styles.caveats}>
        <li>
          <strong>ANAC, dati provvisori.</strong> {anac?.lacune ?? "Rapporto ANAC non disponibile."}
        </li>
        <li>
          <strong>Sopra e sotto soglia UE.</strong> Il rapporto ANAC conta tutte le procedure da 40.000 euro in su.
          Scoreboard e TED contano solo le gare sopra le soglie europee. Gli insiemi sono diversi e i numeri non si
          possono sommare né confrontare direttamente.
        </li>
        <li>
          <strong>TED, copertura parziale.</strong> {ted?.lacune ?? "Avvisi TED non disponibili."}
        </li>
        <li>
          <strong>Un solo partecipante non indica una gara truccata.</strong> Spesso dipende da un mercato piccolo,
          da un bene molto specifico o da un importo poco interessante. Anche una gara con molti offerenti può
          nascondere accordi tra imprese.
        </li>
      </ul>
    </section>
  );
}

function PartecipantiPanel({ rows }: { rows: Rows }) {
  const q = { fonteId: ANAC, periodo: ANAC_PERIODO, dimensione: "numero_partecipanti" };
  const counts = filterIndicatori(rows, { ...q, indicatore: "procedure_per_numero_partecipanti" });
  const totale = counts[0]?.nBase ?? 0;
  return (
    <section className={`panel ${base.procedurePanel}`} aria-labelledby="partecipanti-title">
      <div className={base.sectionHeading}>
        <div>
          <h2 id="partecipanti-title" className="panel-title">Quanti partecipano a ogni procedura</h2>
          <p>
            Procedure pubblicate da gennaio ad aprile 2026, da 40.000 euro in su, esclusi gli affidamenti diretti.
            Ogni barra è la quota di procedure con quel numero di operatori registrati.
          </p>
        </div>
        <span className="tag tag-neutral">ANAC · gen-apr 2026 · {integer(totale)} procedure</span>
      </div>
      <ol className={base.barList} aria-label="Procedure per numero di partecipanti">
        {counts.map((row) => {
          const quota = findIndicatore(rows, {
            ...q,
            indicatore: "procedure_per_numero_partecipanti_quota",
            categoria: row.categoria,
          });
          return (
            <Bar
              key={row.categoria}
              label={row.categoria === "1" ? "1 partecipante" : `${row.categoria} partecipanti`}
              value={cell(quota)}
              note={`${cell(row)} procedure`}
              share={quota?.valore ?? 0}
            />
          );
        })}
      </ol>
      <ScartoNote rows={rows} />
    </section>
  );
}

function NaturaPanel({ rows }: { rows: Rows }) {
  const q = { fonteId: ANAC, periodo: ANAC_PERIODO };
  const medie = NATURE.map((natura) => ({
    natura,
    media: findIndicatore(rows, { ...q, indicatore: "partecipanti_media", dimensione: "natura", categoria: natura }),
    mediana: findIndicatore(rows, {
      ...q,
      indicatore: "partecipanti_mediana",
      dimensione: "natura",
      categoria: natura,
    }),
  }));
  const max = Math.max(...medie.map((m) => m.media?.valore ?? 0), 1);
  const mercati = filterIndicatori(rows, { ...q, indicatore: "partecipanti_mediana", dimensione: "mercato_procedura" });
  const aree = filterIndicatori(rows, { ...q, indicatore: "partecipanti_media", dimensione: "area" }).filter(
    (r) => r.categoria !== "n.c.",
  );
  const classi = filterIndicatori(rows, { ...q, indicatore: "partecipanti_media", dimensione: "classe_importo" });

  return (
    <section className={`panel ${base.subsetPanel}`} aria-labelledby="natura-title">
      <div className={base.sectionHeading}>
        <div>
          <h2 id="natura-title" className="panel-title">Lavori, servizi e forniture</h2>
          <p>
            Nei lavori partecipano in media molti più operatori. In servizi e forniture la procedura tipica ha un solo
            partecipante: la mediana è 1. La media dei lavori è alta perché alcune gare aperte raccolgono decine o
            centinaia di offerte.
          </p>
        </div>
        <span className="tag tag-neutral">ANAC · gen-apr 2026</span>
      </div>
      <ol className={base.barList} aria-label="Partecipanti medi per tipo di contratto">
        {medie.map(({ natura, media, mediana }) => (
          <Bar
            key={natura}
            label={natura}
            value={`media ${cell(media)}`}
            note={`mediana ${cell(mediana)} · ${base0(media)} procedure`}
            share={((media?.valore ?? 0) / max) * 100}
          />
        ))}
      </ol>

      <details className={base.detailTable}>
        <summary>Mediana per tipo di mercato e procedura</summary>
        <ScrollRegion className="table-scroll" role="region" aria-label="Mediana dei partecipanti per mercato e procedura" tabIndex={0}>
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Mercato</th>
                <th scope="col">Procedura</th>
                <th scope="col" className="num">Mediana</th>
                <th scope="col" className="num">Procedure</th>
              </tr>
            </thead>
            <tbody>
              {mercati.map((r) => (
                <tr key={`${r.categoria}-${r.sottocategoria}`}>
                  <th scope="row">{r.categoria}</th>
                  <td>{r.sottocategoria}</td>
                  <td className="num">{cell(r)}</td>
                  <td className="num">{base0(r)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollRegion>
      </details>

      <details className={base.detailTable}>
        <summary>Media per macroarea e per fascia di importo</summary>
        <ScrollRegion className="table-scroll" role="region" aria-label="Partecipanti medi per macroarea e fascia di importo" tabIndex={0}>
          <p className={base.tableHint}>Scorri la tabella verso destra →</p>
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Gruppo</th>
                <th scope="col">Mercato e procedura</th>
                <th scope="col" className="num">Media</th>
                <th scope="col" className="num">Procedure</th>
              </tr>
            </thead>
            <tbody>
              {[...aree, ...classi].map((r) => (
                <tr key={`${r.dimensione}-${r.categoria}-${r.sottocategoria}`}>
                  <th scope="row">{r.categoria}</th>
                  <td>{r.sottocategoria}</td>
                  <td className="num">{cell(r)}</td>
                  <td className="num">{base0(r)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollRegion>
      </details>
    </section>
  );
}

const OD_PART = "anac_od_partecipanti";
const OD_AGG = "anac_od_aggiudicazioni";
const OD_USCENTE = "anac_od_aggiudicatari";
const PERIODI_OD = [
  { periodo: "2025-Q1", label: "gen-apr 2025" },
  { periodo: "2026-Q1", label: "gen-apr 2026" },
  { periodo: "2025", label: "tutto il 2025" },
] as const;
const FUORI_REGIONE = new Set(["Non classificata", "Amministrazioni centrali"]);

/** Scarto tra i dati aperti e il rapporto ANAC sullo stesso periodo: i numeri ufficiali restano quelli ANAC. */
function ScartoNote({ rows }: { rows: Rows }) {
  const q = { fonteId: OD_PART, periodo: ANAC_PERIODO, dimensione: "totale", categoria: "Tutte" };
  const procedure = findIndicatore(rows, { ...q, indicatore: "procedure_con_dati_partecipazione" });
  const operatori = findIndicatore(rows, { ...q, indicatore: "partecipanti_totali" });
  const uno = findIndicatore(rows, { ...q, indicatore: "quota_un_solo_partecipante" });
  if (!procedure || !uno) return null;
  return (
    <p className={base.note}>
      I numeri ufficiali sono quelli del rapporto ANAC. Rifacendo il conto sui dati aperti BDNCP per lo stesso
      periodo risultano {cell(procedure)} procedure, {cell(operatori)} operatori e {cell(uno)} con un solo
      partecipante. Lo scarto dipende da come si contano gli operatori (nei dati aperti per codice fiscale), dalle
      correzioni che ANAC fa sui propri dati e dalla data di estrazione.
    </p>
  );
}

function AndamentoRegioniPanel({ rows }: { rows: Rows }) {
  const od = rows.filter((r) => r.fonteId === OD_PART);
  const tot = (periodo: string) =>
    findIndicatore(od, { indicatore: "quota_un_solo_partecipante", periodo, dimensione: "totale", categoria: "Tutte" });
  const regioni = filterIndicatori(od, {
    indicatore: "quota_un_solo_partecipante",
    periodo: ANAC_PERIODO,
    dimensione: "regione",
  }).sort((a, b) => (b.valore ?? 0) - (a.valore ?? 0));
  if (regioni.length === 0) return null;
  const inRegione = regioni.filter((r) => !FUORI_REGIONE.has(r.categoria));
  const fuori = regioni.filter((r) => FUORI_REGIONE.has(r.categoria));
  const regioni2025 = (categoria: string) =>
    findIndicatore(od, { indicatore: "quota_un_solo_partecipante", periodo: "2025", dimensione: "regione", categoria });
  const enti = filterIndicatori(od, {
    indicatore: "quota_un_solo_partecipante",
    periodo: "2025",
    dimensione: "stazione_appaltante",
  }).sort((a, b) => (b.nBase ?? 0) - (a.nBase ?? 0));

  return (
    <section className={`panel ${base.subsetPanel}`} aria-labelledby="regioni-title">
      <div className={base.sectionHeading}>
        <div>
          <h2 id="regioni-title" className="panel-title">Un solo partecipante, regione per regione</h2>
          <p>
            Il rapporto ANAC si ferma alle macroaree. Con i dati aperti BDNCP si arriva alle regioni e si può
            confrontare lo stesso periodo di due anni diversi. Il perimetro è lo stesso del rapporto: procedure da
            40.000 euro in su, esclusi gli affidamenti diretti.
          </p>
        </div>
        <span className="tag tag-neutral">ANAC BDNCP · Partecipanti</span>
      </div>

      <div className={`stat-strip ${base.threeStats}`}>
        {PERIODI_OD.map(({ periodo, label }) => {
          const row = tot(periodo);
          return (
            <div key={periodo}>
              <span className="stat-label">Un solo partecipante · {label}</span>
              <span className="stat-value">{cell(row)}</span>
              <span className="stat-note">su {base0(row)} procedure</span>
            </div>
          );
        })}
      </div>

      <h3 className={styles.subTitle}>Gennaio-aprile 2026, per regione della stazione appaltante</h3>
      <ol className={base.barList} aria-label="Quota di procedure con un solo partecipante per regione, gennaio-aprile 2026">
        {inRegione.map((r) => (
          <Bar key={r.categoria} label={r.categoria} value={cell(r)} note={`${base0(r)} procedure`} share={r.valore ?? 0} />
        ))}
      </ol>
      {fuori.length > 0 ? (
        <p className={base.note}>
          Fuori dalla classifica:{" "}
          {fuori.map((r, i) => (
            <span key={r.categoria}>
              {i > 0 ? "; " : ""}
              {r.categoria.toLowerCase()} {cell(r)} su {base0(r)} procedure
            </span>
          ))}
          .
        </p>
      ) : null}

      <details className={base.detailTable}>
        <summary>Confronto con tutto il 2025</summary>
        <ScrollRegion className="table-scroll" role="region" aria-label="Un solo partecipante per regione, 2026 e 2025" tabIndex={0}>
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Regione</th>
                <th scope="col" className="num">Gen-apr 2026</th>
                <th scope="col" className="num">Tutto il 2025</th>
                <th scope="col" className="num">Procedure 2025</th>
              </tr>
            </thead>
            <tbody>
              {regioni.map((r) => {
                const prima = regioni2025(r.categoria);
                return (
                  <tr key={r.categoria}>
                    <th scope="row">{r.categoria}</th>
                    <td className="num">{cell(r)}</td>
                    <td className="num">{cell(prima)}</td>
                    <td className="num">{base0(prima)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </ScrollRegion>
      </details>

      {enti.length > 0 ? (
        <details className={base.detailTable}>
          <summary>I {integer(enti.length)} enti con più procedure nel 2025</summary>
          <p className={base.note}>
            In testa ci sono soprattutto centrali di acquisto regionali, che dividono le gare in molti lotti piccoli
            o molto specifici. Una quota alta di procedure con un solo partecipante non dice da sola che la gara
            sia stata chiusa alla concorrenza.
          </p>
          <ScrollRegion className="table-scroll" role="region" aria-label="Enti con più procedure nel 2025" tabIndex={0}>
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Ente</th>
                  <th scope="col" className="num">Procedure</th>
                  <th scope="col" className="num">Un solo partecipante</th>
                </tr>
              </thead>
              <tbody>
                {enti.map((r) => (
                  <tr key={r.categoria}>
                    <th scope="row">{r.categoria}</th>
                    <td className="num">{base0(r)}</td>
                    <td className="num">{cell(r)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollRegion>
        </details>
      ) : null}
    </section>
  );
}

const CLASSI_OFFERTE = ["1", "2", "3-4", "5 e oltre"];

function RibassiPanel({ rows }: { rows: Rows }) {
  const agg = rows.filter((r) => r.fonteId === OD_AGG && r.periodo === "2025");
  const per = (indicatore: string, categoria: string) =>
    findIndicatore(agg, { indicatore, dimensione: "numero_offerte", categoria });
  const mediane = CLASSI_OFFERTE.map((c) => ({ classe: c, mediano: per("ribasso_mediano", c), medio: per("ribasso_medio", c) }));
  if (mediane.every((m) => !m.mediano)) return null;
  const max = Math.max(...mediane.map((m) => m.mediano?.valore ?? 0), 1);
  const vinta = findIndicatore(agg, {
    indicatore: "quota_vinta_dal_ribasso_piu_alto",
    dimensione: "totale",
    categoria: "Tutte",
  });
  const vintaNatura = NATURE.map((natura) => ({
    natura,
    row: findIndicatore(agg, { indicatore: "quota_vinta_dal_ribasso_piu_alto", dimensione: "natura", categoria: natura }),
  }));

  return (
    <section className={`panel ${base.subsetPanel}`} aria-labelledby="ribassi-title">
      <div className={base.sectionHeading}>
        <div>
          <h2 id="ribassi-title" className="panel-title">Più offerte, ribassi più alti</h2>
          <p>
            Ribasso di aggiudicazione delle procedure pubblicate nel 2025, secondo il numero di offerte ammesse.
            La mediana indica il ribasso della gara tipica in ogni gruppo.
          </p>
        </div>
        <span className="tag tag-neutral">ANAC BDNCP · Aggiudicazioni 2025</span>
      </div>
      <ol className={base.barList} aria-label="Ribasso mediano per numero di offerte, 2025">
        {mediane.map(({ classe, mediano, medio }) => (
          <Bar
            key={classe}
            label={classe === "1" ? "1 offerta" : `${classe} offerte`}
            value={`mediana ${cell(mediano)}`}
            note={`media ${cell(medio)} · ${base0(mediano)} procedure`}
            share={((mediano?.valore ?? 0) / max) * 100}
          />
        ))}
      </ol>
      {vinta ? (
        <p className={base.note}>
          Nelle {base0(vinta)} gare che indicano anche il ribasso massimo ricevuto, l&apos;offerta con il ribasso
          più alto ha vinto nel <strong>{cell(vinta)}</strong> dei casi (
          {vintaNatura.map(({ natura, row }, i) => (
            <span key={natura}>
              {i > 0 ? ", " : ""}
              {natura.toLowerCase()} {cell(row)}
            </span>
          ))}
          ). Il dato vale solo per queste gare, una piccola parte del totale. Nei lavori pesa l&apos;esclusione
          delle offerte anomale, che spesso elimina proprio i ribassi più alti.
        </p>
      ) : null}
    </section>
  );
}

function UscentePanel({ rows }: { rows: Rows }) {
  const usc = rows.filter((r) => r.fonteId === OD_USCENTE && r.periodo === ANAC_PERIODO);
  const ind = "quota_riaffidamento_stesso_operatore";
  const totale = findIndicatore(usc, { indicatore: ind, dimensione: "totale", categoria: "Tutte" });
  if (!totale) return null;
  const diretti = findIndicatore(usc, { indicatore: ind, dimensione: "procedura", categoria: "Affidamento diretto" });
  const nature = NATURE.map((n) => ({ n, row: findIndicatore(usc, { indicatore: ind, dimensione: "natura", categoria: n }) }));
  const procedure = filterIndicatori(usc, { indicatore: ind, dimensione: "procedura" })
    .filter((r) => r.categoria !== "Affidamento diretto")
    .sort((a, b) => (b.valore ?? 0) - (a.valore ?? 0));

  return (
    <section className={`panel ${base.subsetPanel}`} aria-labelledby="uscente-title">
      <div className={base.sectionHeading}>
        <div>
          <h2 id="uscente-title" className="panel-title">Quanto spesso rivince chi c&apos;era già</h2>
          <p>
            Abbiamo preso i lotti di gara pubblicati da gennaio ad aprile 2026 per cui la stessa stazione
            appaltante aveva già aggiudicato nel 2025 un contratto con lo stesso codice CPV, cioè la stessa
            categoria di acquisto. Nel {cell(totale)} di questi {base0(totale)} lotti ha vinto di nuovo lo stesso
            operatore. Negli affidamenti diretti la quota sale al {cell(diretti)}.
          </p>
        </div>
        <span className="tag tag-neutral">ANAC BDNCP · gen-apr 2026 su 2025</span>
      </div>
      <ol className={base.barList} aria-label="Lotti vinti dallo stesso operatore del 2025, per tipo di contratto">
        {nature.map(({ n, row }) => (
          <Bar key={n} label={n} value={cell(row)} note={`${base0(row)} lotti`} share={row?.valore ?? 0} />
        ))}
      </ol>
      <details className={base.detailTable}>
        <summary>Per tipo di procedura</summary>
        <ScrollRegion className="table-scroll" role="region" aria-label="Riaffidamento allo stesso operatore per procedura" tabIndex={0}>
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Procedura</th>
                <th scope="col" className="num">Stesso operatore</th>
                <th scope="col" className="num">Lotti</th>
              </tr>
            </thead>
            <tbody>
              {procedure.map((r) => (
                <tr key={r.categoria}>
                  <th scope="row">{r.categoria}</th>
                  <td className="num">{cell(r)}</td>
                  <td className="num">{base0(r)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollRegion>
      </details>
      <p className={base.note}>
        La vittoria dell&apos;operatore uscente non è di per sé un&apos;irregolarità. Nei mercati piccoli o
        specializzati è frequente, e chi svolge già il servizio può fare l&apos;offerta migliore. Va letta insieme
        al numero di partecipanti e ai requisiti chiesti. Inoltre lo stesso codice CPV non indica sempre lo stesso
        oggetto.
      </p>
    </section>
  );
}

const ESECUZIONE = [
  { fonte: "anac_od_subappalti", indicatore: "quota_contratti_con_subappalto", label: "Contratti con almeno un subappalto" },
  { fonte: "anac_od_varianti", indicatore: "quota_contratti_con_variante", label: "Contratti con almeno una variante" },
] as const;

function EsecuzionePanel({ rows }: { rows: Rows }) {
  const pick = (fonte: string, indicatore: string, dimensione: string, categoria: string) =>
    findIndicatore(rows, { fonteId: fonte, indicatore, periodo: "2025", dimensione, categoria });
  const totali = ESECUZIONE.map((e) => ({ ...e, row: pick(e.fonte, e.indicatore, "totale", "Tutte") }));
  if (totali.every((t) => !t.row)) return null;
  const risoluzione = pick("anac_od_fine_contratto", "quota_risoluzione", "totale", "Tutte");

  return (
    <section className={`panel ${base.subsetPanel}`} aria-labelledby="esecuzione-title">
      <div className={base.sectionHeading}>
        <div>
          <h2 id="esecuzione-title" className="panel-title">Dopo la gara: subappalti e varianti</h2>
          <p>
            Contratti pubblicati nel 2025. Molti sono ancora in corso, quindi le quote possono crescere. Gli open
            data non riportano il valore subappaltato né l&apos;aumento di costo e di durata dovuto alle varianti:
            la tabella mostra solo la frequenza.
          </p>
        </div>
        <span className="tag tag-neutral">ANAC BDNCP · contratti 2025</span>
      </div>
      <ScrollRegion className="table-scroll" role="region" aria-label="Subappalti e varianti per tipo di contratto, 2025" tabIndex={0}>
        <table className="table">
          <thead>
            <tr>
              <th scope="col">Contratti 2025</th>
              <th scope="col" className="num">Tutti</th>
              {NATURE.map((n) => (
                <th key={n} scope="col" className="num">
                  {n}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {totali.map(({ fonte, indicatore, label, row }) => (
              <tr key={indicatore}>
                <th scope="row">{label}</th>
                <td className="num">{cell(row)}</td>
                {NATURE.map((n) => (
                  <td key={n} className="num">
                    {cell(pick(fonte, indicatore, "natura", n))}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
      <p className={base.note}>
        Su {totali[0]?.row ? base0(totali[0].row) : "n.d."} contratti.
        {risoluzione
          ? ` Tra i ${base0(risoluzione)} contratti già conclusi, quelli chiusi con una risoluzione sono il ${cell(risoluzione)}: la base è ancora piccola.`
          : ""}
      </p>
    </section>
  );
}

const SCOREBOARD = [
  { indicatore: "scoreboard_single_bidder", label: "Gare con una sola offerta" },
  { indicatore: "scoreboard_solo_prezzo", label: "Aggiudicate solo sul prezzo" },
  { indicatore: "scoreboard_procedure_in_lotti", label: "Gare divise in lotti" },
  { indicatore: "scoreboard_offerte_da_pmi", label: "Offerte presentate da PMI" },
  { indicatore: "scoreboard_contratti_a_pmi", label: "Contratti vinti da PMI" },
  { indicatore: "scoreboard_nessun_bando", label: "Procedure senza bando" },
] as const;

function ScoreboardPanel({ rows }: { rows: Rows }) {
  const sms = rows.filter((r) => r.fonteId === SMS && r.periodo === "2024");
  const pick = (indicatore: string, categoria: string) =>
    sms.find((r) => r.indicatore === indicatore && r.categoria === categoria);
  const tempiIt = pick("scoreboard_tempi_decisione", "Italia");
  const tempiUe = pick("scoreboard_tempi_decisione", "UE (paese di riferimento)");

  return (
    <section className={`panel ${base.thresholdPanel}`} aria-labelledby="scoreboard-title">
      <div className={base.sectionHeading}>
        <div>
          <h2 id="scoreboard-title" className="panel-title">L&apos;Italia rispetto all&apos;Europa</h2>
          <p>
            Gare sopra soglia UE pubblicate su TED nel 2024. Il termine di confronto è il valore di un paese europeo
            tipico scelto dalla Commissione, non la media UE.
          </p>
        </div>
        <span className="tag tag-neutral">Commissione UE · Scoreboard 2024</span>
      </div>
      <div className={styles.legend} aria-hidden="true">
        <span><i className={styles.swatchItaly} /> Italia</span>
        <span><i className={styles.swatchRef} /> Paese UE di riferimento</span>
      </div>
      <ul className={styles.pairList} aria-label="Indicatori Scoreboard, Italia e paese di riferimento">
        {SCOREBOARD.map(({ indicatore, label }) => {
          const it = pick(indicatore, "Italia");
          const ue = pick(indicatore, "UE (paese di riferimento)");
          return (
            <li key={indicatore}>
              <span className={styles.pairLabel}>{label}</span>
              <div className={styles.pairRow}>
                <div className={styles.pairTrack} aria-hidden="true">
                  <i className={styles.pairItaly} style={{ width: `${it?.valore ?? 0}%` }} />
                </div>
                <strong>Italia {cell(it)}</strong>
              </div>
              <div className={styles.pairRow}>
                <div className={styles.pairTrack} aria-hidden="true">
                  <i className={styles.pairRef} style={{ width: `${ue?.valore ?? 0}%` }} />
                </div>
                <span>UE {cell(ue)}</span>
              </div>
            </li>
          );
        })}
      </ul>
      <p className={base.note}>
        Tempo medio tra la scadenza delle offerte e l&apos;aggiudicazione: <strong>{cell(tempiIt)}</strong> in Italia,{" "}
        {cell(tempiUe)} nel paese di riferimento.
      </p>
    </section>
  );
}

const PESI_ORDINE = ["meno di 20", "20", "tra 20 e 30", "30", "tra 30 e 100", "100 (solo prezzo)"];

function TedPanel({ rows }: { rows: Rows }) {
  const ted = rows.filter((r) => r.fonteId === TED);
  const q = { periodo: TED_PERIODO };
  const senzaAq = findIndicatore(ted, {
    ...q,
    indicatore: "lotti_con_una_sola_offerta",
    dimensione: "totale_senza_aq",
    categoria: "Tutte",
  });
  const soloPrezzo = findIndicatore(ted, {
    ...q,
    indicatore: "lotti_con_una_sola_offerta",
    dimensione: "criterio",
    categoria: "Solo prezzo",
  });
  const qualita = findIndicatore(ted, {
    ...q,
    indicatore: "lotti_con_una_sola_offerta",
    dimensione: "criterio",
    categoria: "Qualità e prezzo",
  });
  const avvisiPrezzo = findIndicatore(ted, {
    ...q,
    indicatore: "avvisi_aggiudicati_solo_sul_prezzo",
    dimensione: "totale",
    categoria: "Tutte",
  });
  const nature = NATURE.map((natura) => ({
    natura,
    row: findIndicatore(ted, {
      ...q,
      indicatore: "lotti_con_una_sola_offerta",
      dimensione: "natura_senza_aq",
      categoria: natura,
    }),
  }));
  const pesi = filterIndicatori(ted, {
    ...q,
    indicatore: "distribuzione_peso_prezzo",
    dimensione: "totale",
    categoria: "Tutte",
  }).sort((a, b) => PESI_ORDINE.indexOf(a.sottocategoria) - PESI_ORDINE.indexOf(b.sottocategoria));
  const pesiBase = pesi[0]?.nBase ?? null;
  const estero = findIndicatore(ted, {
    ...q,
    indicatore: "quota_lotti_vinti_da_imprese_estere",
    dimensione: "totale",
    categoria: "Tutte",
  });
  const copertura = ted
    .filter((r) => r.indicatore === "copertura_offerte_dichiarate" && r.dimensione === "totale")
    .sort((a, b) => a.periodo.localeCompare(b.periodo));

  return (
    <section className={`panel ${base.coveragePanel}`} aria-labelledby="ted-title">
      <div className={base.sectionHeading}>
        <div>
          <h2 id="ted-title" className="panel-title">Gare sopra soglia UE: offerte e prezzo</h2>
          <p>
            Avvisi di aggiudicazione pubblicati su TED da committenti italiani, dal 2024 al 2026. Contiamo i lotti
            con il numero di offerte dichiarato, escluse le procedure negoziate senza bando.
          </p>
        </div>
        <span className="tag tag-neutral">TED · 2024-2026 · sopra soglia</span>
      </div>

      <div className={`stat-strip ${base.threeStats}`}>
        <div>
          <span className="stat-label">Lotti con una sola offerta</span>
          <span className="stat-value">{cell(senzaAq)}</span>
          <span className="stat-note">su {base0(senzaAq)} lotti, esclusi gli accordi quadro</span>
        </div>
        <div>
          <span className="stat-label">Una sola offerta, se conta solo il prezzo</span>
          <span className="stat-value">{cell(soloPrezzo)}</span>
          <span className="stat-note">{cell(qualita)} quando conta anche la qualità</span>
        </div>
        <div>
          <span className="stat-label">Avvisi aggiudicati solo sul prezzo</span>
          <span className="stat-value">{cell(avvisiPrezzo)}</span>
          <span className="stat-note">su {base0(avvisiPrezzo)} avvisi con criterio dichiarato</span>
        </div>
      </div>

      <h3 className={styles.subTitle}>Lotti con una sola offerta, per tipo di contratto</h3>
      <ol className={base.barList} aria-label="Lotti TED con una sola offerta per tipo di contratto">
        {nature.map(({ natura, row }) => (
          <Bar key={natura} label={natura} value={cell(row)} note={`${base0(row)} lotti`} share={row?.valore ?? 0} />
        ))}
      </ol>

      <h3 className={styles.subTitle}>Quanti punti su 100 vale il prezzo</h3>
      <p className={base.note}>
        Avvisi a lotto unico che dichiarano i punti di ogni criterio, 2024-2026{pesiBase ? ` (${integer(pesiBase)} avvisi)` : ""}.
      </p>
      <ol className={base.barList} aria-label="Distribuzione del peso del prezzo">
        {pesi.map((row) => (
          <Bar
            key={row.sottocategoria}
            label={row.sottocategoria === "100 (solo prezzo)" ? "100 punti, solo prezzo" : `${row.sottocategoria} punti`}
            value={cell(row)}
            share={row.valore ?? 0}
          />
        ))}
      </ol>

      <p className={base.note}>
        Quota di avvisi che riporta il numero di offerte:{" "}
        {copertura.map((r, i) => (
          <span key={r.periodo}>
            {i > 0 ? ", " : ""}
            {cell(r)} nel {r.periodo}
          </span>
        ))}
        .
      </p>
      {estero ? (
        <p className={base.note}>
          Lotti vinti da imprese con sede all&apos;estero: <strong>{cell(estero)}</strong> dei {base0(estero)} lotti
          per cui l&apos;avviso permette di risalire al paese del vincitore.
        </p>
      ) : null}
    </section>
  );
}

const SIM = "dvns_simulazione_formule";
const SIM_RIBASSI = ["ribasso 10%", "ribasso 20%", "ribasso 30%"];

function FormulePanel({ rows }: { rows: Rows }) {
  const periodo = "peso 30";
  const sim = rows.filter((r) => r.fonteId === SIM && r.periodo === periodo);
  const divari = sim
    .filter((r) => r.indicatore === "divario_punti_30_10")
    .sort((a, b) => (b.valore ?? 0) - (a.valore ?? 0));
  if (divari.length === 0) return null;
  const max = Math.max(...divari.map((r) => r.valore ?? 0), 1);
  const punti = (formula: string, ribasso: string) =>
    findIndicatore(sim, { indicatore: "punti_prezzo_simulati", dimensione: "formula", categoria: formula, sottocategoria: ribasso });

  return (
    <section className={`panel ${base.subsetPanel}`} aria-labelledby="formule-title">
      <div className={base.sectionHeading}>
        <div>
          <h2 id="formule-title" className="panel-title">Quanto conta il ribasso con ogni formula</h2>
          <p>
            Il disciplinare decide con una formula quanti punti dare a ogni ribasso. Abbiamo simulato una gara con tre
            offerte, con ribassi del 10, del 20 e del 30%, e 30 punti su 100 assegnati al prezzo. La barra mostra
            quanti punti separano l&apos;offerta con il ribasso più alto da quella con il più basso: meno punti
            vuol dire che il prezzo pesa meno e decide di più l&apos;offerta tecnica.
          </p>
        </div>
        <span className="tag tag-neutral">Simulazione DVNS · non sono dati di gara</span>
      </div>
      <ol className={base.barList} aria-label="Punti di distacco tra ribasso del 30% e del 10%, per formula">
        {divari.map((r) => (
          <Bar
            key={r.categoria}
            label={r.categoria}
            value={`${cell(r)} punti`}
            note="tra 30% e 10% di ribasso"
            share={((r.valore ?? 0) / max) * 100}
          />
        ))}
      </ol>
      <details className={base.detailTable}>
        <summary>Punti per ogni ribasso</summary>
        <ScrollRegion className="table-scroll" role="region" aria-label="Punti economici simulati per formula e ribasso" tabIndex={0}>
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Formula</th>
                {SIM_RIBASSI.map((r) => (
                  <th key={r} scope="col" className="num">
                    {r.replace("ribasso ", "")}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {divari.map((d) => (
                <tr key={d.categoria}>
                  <th scope="row">{d.categoria}</th>
                  {SIM_RIBASSI.map((r) => (
                    <td key={r} className="num">
                      {cell(punti(d.categoria, r))}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollRegion>
      </details>
      <p className={base.note}>
        Le formule che riducono il distacco servono anche a scoraggiare ribassi troppo alti per eseguire poi il
        contratto. Con la formula a tetto il punteggio pieno scatta solo oltre una soglia fissa di ribasso, quindi
        anche un&apos;offerta unica può non ottenerlo.
      </p>
    </section>
  );
}

const REQUISITI = [
  { indicatore: "testo_requisiti_fatturato", label: "Chiedono un fatturato minimo" },
  { indicatore: "testo_requisiti_esperienza_analoga", label: "Chiedono contratti analoghi già svolti" },
  { indicatore: "testo_requisiti_certificazioni", label: "Chiedono certificazioni" },
  { indicatore: "testo_requisiti_cita_committenti_pubblici", label: "Citano committenti pubblici" },
  { indicatore: "testo_requisiti_esperienza_analoga_e_committenti_pubblici", label: "Esperienza analoga con committenti pubblici" },
  { indicatore: "testo_requisiti_solo_rinvio_ai_documenti", label: "Rinviano solo al disciplinare" },
] as const;

function RequisitiPanel({ rows }: { rows: Rows }) {
  const bandi = rows.filter((r) => r.fonteId === BANDI && r.periodo === "2025" && r.categoria === "Tutte");
  const pick = (indicatore: string) => bandi.find((r) => r.indicatore === indicatore);
  const analizzati = pick("bandi_analizzati");
  const conTesto = pick("bandi_con_testo_requisiti");
  const baseTesto = pick(REQUISITI[0].indicatore)?.nBase ?? null;

  return (
    <section className={`panel ${base.subsetPanel}`} aria-labelledby="requisiti-title">
      <div className={base.sectionHeading}>
        <div>
          <h2 id="requisiti-title" className="panel-title">Cosa chiedono i bandi per partecipare</h2>
          <p>
            Su {cell(analizzati)} bandi TED del 2025, solo il {cell(conTesto)} riporta il testo dei requisiti
            {baseTesto ? ` (${integer(baseTesto)} bandi)` : ""}, e le quote sono calcolate su questi. Vengono da una
            ricerca di parole chiave nel testo e sono quindi indicative: i requisiti completi sono nel disciplinare
            di gara.
          </p>
        </div>
        <span className="tag tag-neutral">TED · bandi 2025</span>
      </div>
      <ol className={base.barList} aria-label="Requisiti citati nel testo dei bandi TED 2025">
        {REQUISITI.map(({ indicatore, label }) => {
          const row = pick(indicatore);
          return <Bar key={indicatore} label={label} value={cell(row)} share={row?.valore ?? 0} />;
        })}
      </ol>
    </section>
  );
}

function DomandePanel({ data }: { data: AppaltiConcorrenzaData }) {
  return (
    <section className={`panel ${base.subsetPanel}`} aria-labelledby="domande-title">
      <div className={base.sectionHeading}>
        <div>
          <h2 id="domande-title" className="panel-title">Le domande dello studio</h2>
          <p>
            Per molte domande servono i disciplinari e i verbali di gara, che non fanno parte dei dati pubblicati.
            Per ognuna indichiamo cosa si può già dire e cosa manca.
          </p>
        </div>
        <span className="tag tag-neutral">{integer(data.domande.length)} domande</span>
      </div>
      <ol className={styles.domande}>
        {data.domande.map((d) => (
          <li key={d.id}>
            <details className={base.methodDetails}>
              <summary>
                <span className={styles.domandaNum}>{d.ordine}</span> {d.tema}
              </summary>
              <div className={styles.domandaBody}>
                <p>{d.domanda}</p>
                <p>
                  <strong>Con i dati di oggi.</strong> {d.datiDisponibili}
                </p>
                <p>
                  <strong>Cosa manca.</strong> {d.lacune}
                </p>
              </div>
            </details>
          </li>
        ))}
      </ol>
    </section>
  );
}

function FontiPanel({ data }: { data: AppaltiConcorrenzaData }) {
  // I salti dei fornitori stanno solo in /controlli/radar-anomalie, con la loro fonte.
  const fontiPagina = data.fonti.filter((f) => f.id !== SALTI_FONTE);
  return (
    <section className={`panel ${base.sourcePanel}`} aria-labelledby="fonti-title">
      <h2 id="fonti-title" className="panel-title">Fonti, licenze e limiti</h2>
      <p>
        I numeri della pagina vengono da fonti pubbliche, tranne la simulazione delle formule. Per ogni fonte
        indichiamo periodo, licenza e limiti.
      </p>
      <dl className={`${base.sourceList} ${styles.fonti}`}>
        {fontiPagina.map((fonte) => (
          <div key={fonte.id}>
            <dt>{fonte.ente}</dt>
            <dd>
              <a className="link-external" href={fonte.urlDocumento ?? fonte.url} target="_blank" rel="noreferrer">
                {fonte.nome}
              </a>
              <span className={styles.fonteMeta}>
                {fonte.periodo} · Licenza:{" "}
                {fonte.licenzaUrl ? (
                  <a href={fonte.licenzaUrl} target="_blank" rel="noreferrer">
                    {fonte.licenza}
                  </a>
                ) : (
                  fonte.licenza
                )}
                {fonte.caricata ? "" : " · non ancora usato in questa pagina"}
              </span>
              <span className={styles.fonteMeta}>{fonte.copertura}</span>
            </dd>
          </div>
        ))}
      </dl>
      <details className={base.methodDetails}>
        <summary>Cosa non sappiamo ancora</summary>
        <ul>
          {fontiPagina
            .filter((f) => f.lacune)
            .map((f) => (
              <li key={f.id}>
                <strong>{f.nome}.</strong> {f.lacune}
              </li>
            ))}
        </ul>
      </details>
      {fontiPagina.some((f) => f.caricata && f.id !== SIM && f.licenza.includes("CC BY-SA")) ? (
        <p className={base.note}>
          I dati aggregati qui pubblicati a partire da fonti in CC BY-SA 4.0 sono condivisi con la stessa licenza.
        </p>
      ) : null}
      {data.fonti[0]?.consultataIl ? (
        <p className={base.note}>Fonti consultate il {longDate(data.fonti[0].consultataIl)}.</p>
      ) : null}
    </section>
  );
}

export default async function ConcorrenzaPage() {
  const data = await tryLoadAppaltiConcorrenza();

  return (
    <main className={`shell page ${base.page}`}>
      <div className={base.intro}>
        <div className="page-intro">
          <h1>Quante imprese partecipano alle gare pubbliche</h1>
          <p>
            Quante offerte arrivano a ogni gara, quanto pesa il prezzo e quali requisiti si chiedono alle imprese,
            secondo i dati pubblici disponibili oggi.
          </p>
        </div>
        <p className={base.scopeLine}>
          <span>
            <strong>Fonti</strong> ANAC, rapporto gen-apr 2026
          </span>
          <span>· Commissione UE, Scoreboard 2024</span>
          <span>· TED, avvisi 2024-2026</span>
          <span>· ANAC, aggiudicatari e subappalti 2019-2025</span>
        </p>
      </div>

      <Rimando href="/appalti/offerta-unica" titolo="Le gare con una sola offerta, in breve">Il quadro dell&apos;anno in DVNS Appalti, dove si può cercare ogni contratto.</Rimando>

      {!data ? (
        <section className="notice" role="alert">
          <h2>Dati non disponibili in questo momento</h2>
          <p>Non riusciamo a leggere gli indicatori. Riprova più tardi.</p>
        </section>
      ) : (
        <>
          <Headline rows={data.indicatori} />
          <InEvidenzaPanel rows={data.indicatori} />
          <Caveats data={data} />
          <OffertaUnicaPanel rows={data.indicatori} />
          <AffidamentiSenzaGaraPanel rows={data.indicatori} />
          <SubappaltiPanel rows={data.indicatori} />
          <PartecipantiPanel rows={data.indicatori} />
          <AndamentoRegioniPanel rows={data.indicatori} />
          <NaturaPanel rows={data.indicatori} />
          <RibassiPanel rows={data.indicatori} />
          <UscentePanel rows={data.indicatori} />
          <ScoreboardPanel rows={data.indicatori} />
          <TedPanel rows={data.indicatori} />
          <FormulePanel rows={data.indicatori} />
          <RequisitiPanel rows={data.indicatori} />
          <EsecuzionePanel rows={data.indicatori} />
          <DomandePanel data={data} />
          <FontiPanel data={data} />
        </>
      )}

      <p className={base.nextStep}>
        Altre pagine sugli appalti: <Link className="link-arrow" href="/appalti">DVNS Appalti</Link>{" "}
        <Link className="link-arrow" href="/appalti/ted">Avvisi TED</Link>{" "}
        <Link className="link-arrow" href="/appalti/bandi-aperti">Bandi aperti</Link>
      </p>
    </main>
  );
}
