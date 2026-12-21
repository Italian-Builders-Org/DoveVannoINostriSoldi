import Link from "next/link";

import {
  filterIndicatori,
  findIndicatore,
  formatIndicatoreValore,
  type AppaltiConcorrenzaIndicatore,
} from "@/lib/appalti-concorrenza";
import { integer } from "@/lib/format";

import base from "../appalti.module.css";
import { BarList } from "./bar-list";
import { ScrollRegion } from "../scroll-region";
import styles from "./concorrenza.module.css";

type Rows = readonly AppaltiConcorrenzaIndicatore[];

export const OFFERTA_UNICA_FONTE = "anac_od_offerta_unica";
const PERIODO = "2019-2025";
const ANNI = ["2019", "2020", "2021", "2022", "2023", "2024", "2025"];
const PRIME_RIGHE = 15;

function cell(row: AppaltiConcorrenzaIndicatore | undefined): string {
  return row ? formatIndicatoreValore(row) : "n.d.";
}

/** Link alla ricerca degli operatori: nessun prefetch, la tabella ha decine di nomi. */
export function OperatoreLink({ nome }: { nome: string }) {
  // Il suffisso "(2)" distingue due codici fiscali con lo stesso nome: non va nella ricerca.
  const q = nome.replace(/ \(\d+\)$/, "");
  return (
    <Link className={styles.operatoreLink} href={`/appalti/operatori?q=${encodeURIComponent(q)}`} prefetch={false}>
      {nome}
    </Link>
  );
}

type Riga = {
  key: string;
  categoria: string;
  sottocategoria: string;
  vinte?: AppaltiConcorrenzaIndicatore;
  unica: AppaltiConcorrenzaIndicatore;
  quota?: AppaltiConcorrenzaIndicatore;
  valore?: AppaltiConcorrenzaIndicatore;
  extra?: AppaltiConcorrenzaIndicatore;
};

function righe(rows: Rows, dimensione: string, extra: string): Riga[] {
  const q = { fonteId: OFFERTA_UNICA_FONTE, periodo: PERIODO, dimensione };
  const trova = (indicatore: string, r: AppaltiConcorrenzaIndicatore) =>
    findIndicatore(rows, { ...q, indicatore, categoria: r.categoria, sottocategoria: r.sottocategoria });
  return filterIndicatori(rows, { ...q, indicatore: "gare_offerta_unica" })
    .sort((a, b) => (b.valore ?? 0) - (a.valore ?? 0) || (b.nBase ?? 0) - (a.nBase ?? 0))
    .map((r) => ({
      key: `${r.categoria}|${r.sottocategoria}`,
      categoria: r.categoria,
      sottocategoria: r.sottocategoria,
      vinte: trova("gare_vinte", r),
      unica: r,
      quota: trova("quota_offerta_unica", r),
      valore: trova("valore_offerta_unica", r),
      extra: trova(extra, r),
    }));
}

function TabellaImprese({ items, label }: { items: Riga[]; label: string }) {
  return (
    <ScrollRegion className="table-scroll" role="region" aria-label={label} tabIndex={0}>
      <table className="table">
        <thead>
          <tr>
            <th scope="col">Impresa</th>
            <th scope="col" className="num">Con una sola offerta</th>
            <th scope="col" className="num">Gare vinte</th>
            <th scope="col" className="num">Quota</th>
            <th scope="col" className="num">Valore con una sola offerta</th>
            <th scope="col" className="num">Stazioni appaltanti</th>
          </tr>
        </thead>
        <tbody>
          {items.map((r) => (
            <tr key={r.key}>
              <th scope="row">
                <OperatoreLink nome={r.categoria} />
              </th>
              <td className="num">{cell(r.unica)}</td>
              <td className="num">{cell(r.vinte)}</td>
              <td className="num">{cell(r.quota)}</td>
              <td className="num">{cell(r.valore)}</td>
              <td className="num">{cell(r.extra)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollRegion>
  );
}

function TabellaCoppie({ items, label }: { items: Riga[]; label: string }) {
  return (
    <ScrollRegion className="table-scroll" role="region" aria-label={label} tabIndex={0}>
      <table className="table">
        <thead>
          <tr>
            <th scope="col">Stazione appaltante</th>
            <th scope="col">Impresa</th>
            <th scope="col" className="num">Con una sola offerta</th>
            <th scope="col" className="num">Gare vinte</th>
            <th scope="col" className="num">Valore con una sola offerta</th>
            <th scope="col" className="num">Quota delle gare della stazione</th>
          </tr>
        </thead>
        <tbody>
          {items.map((r) => (
            <tr key={r.key}>
              <th scope="row">{r.categoria}</th>
              <td>
                <OperatoreLink nome={r.sottocategoria} />
              </td>
              <td className="num">{cell(r.unica)}</td>
              <td className="num">{cell(r.vinte)}</td>
              <td className="num">{cell(r.valore)}</td>
              <td className="num">{cell(r.extra)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollRegion>
  );
}

function Divisa({
  items,
  label,
  resto,
  Tabella,
}: {
  items: Riga[];
  label: string;
  resto: string;
  Tabella: typeof TabellaImprese;
}) {
  const prime = items.slice(0, PRIME_RIGHE);
  const altre = items.slice(PRIME_RIGHE);
  return (
    <>
      <Tabella items={prime} label={label} />
      {altre.length > 0 ? (
        <details className={base.detailTable}>
          <summary>
            {resto} ({integer(altre.length)})
          </summary>
          <Tabella items={altre} label={`${label}, posizioni successive`} />
        </details>
      ) : null}
    </>
  );
}

export function OffertaUnicaPanel({ rows }: { rows: Rows }) {
  const anno = (indicatore: string, periodo: string) =>
    findIndicatore(rows, { fonteId: OFFERTA_UNICA_FONTE, indicatore, periodo, dimensione: "offerta_unica_anno" });
  const imprese = righe(rows, "offerta_unica_impresa", "stazioni_distinte");
  if (imprese.length === 0) return null;
  const coppie = righe(rows, "offerta_unica_coppia", "quota_gare_stazione");
  const sanita = righe(rows, "offerta_unica_sanita_impresa", "stazioni_distinte");

  const somma = (indicatore: string) =>
    ANNI.reduce((acc, p) => acc + (anno(indicatore, p)?.valore ?? 0), 0);
  const esiti = somma("gare_con_esito");
  const uniche = somma("gare_offerta_unica");
  const completi = ANNI.slice(0, 5);
  const esitiPieni = completi.reduce((acc, p) => acc + (anno("gare_con_esito", p)?.valore ?? 0), 0);
  const unichePiene = completi.reduce((acc, p) => acc + (anno("gare_offerta_unica", p)?.valore ?? 0), 0);
  const pct = (parte: number, tot: number) =>
    tot ? `${(Math.round((1000 * parte) / tot) / 10).toLocaleString("it-IT", { minimumFractionDigits: 1 })}%` : "n.d.";
  const quotaPiena = pct(unichePiene, esitiPieni);

  return (
    <section className={`panel ${base.subsetPanel}`} aria-labelledby="offerta-unica-title">
      <div className={base.sectionHeading}>
        <div>
          <h2 id="offerta-unica-title" className="panel-title">
            Chi vince le gare con una sola offerta
          </h2>
          <p>
            Gare dal 2019 al 2025 in cui più imprese potevano presentare un&apos;offerta, ma ne è arrivata una
            sola. Il dato incrocia il numero di offerte ammesse con il nome del vincitore. Un&apos;offerta unica
            non prova un&apos;irregolarità: può dipendere da un bene molto specifico, da un mercato piccolo o da un
            importo poco interessante. Quando però la stessa impresa vince molte volte da sola presso la stessa
            stazione appaltante, la coppia merita una verifica.
          </p>
        </div>
        <span className="tag tag-neutral">ANAC BDNCP · Aggiudicatari 2019-2025</span>
      </div>

      <div className={`stat-strip ${base.threeStats}`}>
        <div>
          <span className="stat-label">Gare con esito e numero di offerte</span>
          <span className="stat-value">{integer(esiti)}</span>
          <span className="stat-note">dal 2019 al 2025</span>
        </div>
        <div>
          <span className="stat-label">Vinte con una sola offerta</span>
          <span className="stat-value">{integer(uniche)}</span>
          <span className="stat-note">
            {pct(uniche, esiti)} delle gare con esito
          </span>
        </div>
        <div>
          <span className="stat-label">Con una sola offerta, 2019-2023</span>
          <span className="stat-value">{quotaPiena}</span>
          <span className="stat-note">anni con più esiti pubblicati</span>
        </div>
      </div>

      <div className={styles.chartGrid}>
        <BarList
          titolo="Quota di gare vinte con una sola offerta, per anno"
          items={ANNI.map((p) => {
            const r = anno("quota_offerta_unica", p);
            return { key: p, label: p, valore: r?.valore ?? 0, testo: cell(r) };
          })}
          compatto
          nota="Per il 2024 e il 2025 gli esiti pubblicati sono pochi."
        />
        <BarList
          titolo="Imprese con più gare vinte da sole"
          items={imprese.slice(0, 10).map((r) => ({ key: r.key, label: r.categoria, valore: r.unica.valore ?? 0, testo: cell(r.unica) }))}
        />
      </div>

      <ScrollRegion className="table-scroll" role="region" aria-label="Gare con una sola offerta per anno" tabIndex={0}>
        <table className="table">
          <thead>
            <tr>
              <th scope="col">Anno</th>
              <th scope="col" className="num">Gare con esito</th>
              <th scope="col" className="num">Esiti disponibili</th>
              <th scope="col" className="num">Con una sola offerta</th>
              <th scope="col" className="num">Valore</th>
            </tr>
          </thead>
          <tbody>
            {ANNI.map((p) => (
              <tr key={p}>
                <th scope="row">{p}</th>
                <td className="num">{cell(anno("gare_con_esito", p))}</td>
                <td className="num">{cell(anno("copertura_esiti", p))}</td>
                <td className="num">{cell(anno("quota_offerta_unica", p))}</td>
                <td className="num">{cell(anno("valore_offerta_unica", p))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
      <p className={base.note}>
        &quot;Esiti disponibili&quot; è la quota di gare dell&apos;anno per cui ANAC pubblica sia il numero di offerte
        sia il vincitore. Per il 2024 e il 2025 è bassa perché il dataset delle aggiudicazioni si ferma a gennaio
        2026: le quote di quegli anni sono calcolate su meno gare e cambieranno.
      </p>

      <h3 className={styles.subTitle}>Le imprese con più gare vinte da sole</h3>
      <p className={base.note}>
        Imprese con almeno 10 gare vinte nel periodo. Farmaci e dispositivi medici sono in una tabella a parte,
        perché brevetti ed esclusive rendono l&apos;offerta unica spesso inevitabile. Ogni nome apre la ricerca
        tra gli operatori.
      </p>
      <Divisa
        items={imprese}
        label="Imprese con più gare vinte con una sola offerta, 2019-2025"
        resto="Le altre imprese della classifica"
        Tabella={TabellaImprese}
      />

      {coppie.length > 0 ? (
        <>
          <h3 className={styles.subTitle}>Stessa stazione appaltante, stessa impresa</h3>
          <p className={base.note}>
            Coppie con almeno 10 gare vinte. L&apos;ultima colonna dice quanta parte delle gare con esito della
            stazione appaltante è andata a quell&apos;impresa.
          </p>
          <Divisa
            items={coppie}
            label="Coppie stazione appaltante e impresa con più gare vinte con una sola offerta, 2019-2025"
            resto="Le altre coppie della classifica"
            Tabella={TabellaCoppie}
          />
        </>
      ) : null}

      {sanita.length > 0 ? (
        <details className={base.detailTable}>
          <summary>Farmaci e dispositivi medici ({integer(sanita.length)} imprese)</summary>
          <TabellaImprese items={sanita} label="Farmaci e dispositivi medici, gare vinte con una sola offerta, 2019-2025" />
        </details>
      ) : null}

      <details className={base.detailTable}>
        <summary>Come sono calcolati questi numeri</summary>
        <ul className={base.note}>
          <li>
            Procedure da 40.000 euro in su con un confronto tra operatori: aperte, ristrette, negoziate con bando o
            con più invitati, sistemi dinamici. Sono escluse le negoziate senza pubblicazione, dove la legge ammette
            un solo invitato, oltre ad affidamenti diretti, adesioni a convenzioni, servizi finanziari e
            assicurativi, concorsi e contraente generale.
          </li>
          <li>
            Una sola offerta significa una sola offerta ammessa. Quando il numero è zero o non è indicato la gara
            resta fuori. Se una gara ha più esiti conta quello con più offerte.
          </li>
          <li>
            Il vincitore è l&apos;impresa singola o la capogruppo del raggruppamento. Le imprese sono contate per
            codice fiscale; due codici con lo stesso nome restano separati. Le ditte individuali e i professionisti
            sono contati ma non nominati.
          </li>
          <li>
            In decine di migliaia di righe ANAC scrive &quot;IMPRESA INESISTENTE&quot; al posto del nome, con codici
            fiscali validi. Il nome è ricostruito dagli altri record dello stesso codice.
          </li>
          <li>
            Il valore è il più basso tra base d&apos;asta e importo aggiudicato, perché alcuni importi sono
            registrati con errori di due o tre ordini di grandezza.
          </li>
        </ul>
      </details>
    </section>
  );
}
