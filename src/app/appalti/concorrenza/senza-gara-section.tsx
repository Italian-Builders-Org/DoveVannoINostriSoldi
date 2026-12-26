import Link from "next/link";
import type { ReactNode } from "react";

import {
  filterIndicatori,
  findIndicatore,
  formatIndicatoreValore,
  type AppaltiConcorrenzaIndicatore,
} from "@/lib/appalti-concorrenza";
import { integer } from "@/lib/format";

import base from "../appalti.module.css";
import { ScrollRegion } from "../scroll-region";
import styles from "./concorrenza.module.css";
import { BarList, type Barra } from "./bar-list";
import { OFFERTA_UNICA_FONTE, OperatoreLink } from "./offerta-unica-section";

type Row = AppaltiConcorrenzaIndicatore;
type Rows = readonly Row[];

export const AFFIDAMENTI_FONTE = "anac_od_affidamenti_diretti";
export const SUBAPPALTI_FONTE = "anac_od_subappalti_perdenti";
const PERIODO = "2019-2025";
const ANNI = ["2019", "2020", "2021", "2022", "2023", "2024", "2025"];
const PRIME_RIGHE = 15;
const MOTIVO_NESSUNO = "Nessuna eccezione indicata nel record";

function cell(row: Row | undefined): string {
  return row ? formatIndicatoreValore(row) : "n.d.";
}

type Item = { key: string; categoria: string; sottocategoria: string; nota: string | null; v: Record<string, Row | undefined> };
type Col = { label: string; num?: boolean; render: (it: Item) => ReactNode };

/** Righe di una dimensione, una per categoria e sottocategoria, ordinate sull'indicatore principale. */
function items(rows: Rows, fonteId: string, dimensione: string, principale: string, altri: string[] = []): Item[] {
  const q = { fonteId, periodo: PERIODO, dimensione };
  return filterIndicatori(rows, { ...q, indicatore: principale })
    .sort((a, b) => (b.valore ?? 0) - (a.valore ?? 0) || a.categoria.localeCompare(b.categoria, "it"))
    .map((r) => ({
      key: `${r.categoria}|${r.sottocategoria}`,
      categoria: r.categoria,
      sottocategoria: r.sottocategoria,
      nota: r.nota,
      v: Object.fromEntries([
        [principale, r],
        ...altri.map((ind) => [
          ind,
          findIndicatore(rows, { ...q, indicatore: ind, categoria: r.categoria, sottocategoria: r.sottocategoria }),
        ]),
      ]),
    }));
}

function Tabella({ cols, rows, label }: { cols: Col[]; rows: Item[]; label: string }) {
  return (
    <ScrollRegion className="table-scroll" role="region" aria-label={label} tabIndex={0}>
      <table className="table">
        <thead>
          <tr>
            {cols.map((c) => (
              <th key={c.label} scope="col" className={c.num ? "num" : undefined}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((it) => (
            <tr key={it.key}>
              {cols.map((c, i) =>
                i === 0 ? (
                  <th key={c.label} scope="row">
                    {c.render(it)}
                  </th>
                ) : (
                  <td key={c.label} className={c.num ? "num" : undefined}>
                    {c.render(it)}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollRegion>
  );
}

/** Prime righe visibili, le altre in un riquadro da aprire. */
function Divisa({ cols, rows, label, resto }: { cols: Col[]; rows: Item[]; label: string; resto: string }) {
  if (rows.length === 0) return null;
  const altre = rows.slice(PRIME_RIGHE);
  return (
    <>
      <Tabella cols={cols} rows={rows.slice(0, PRIME_RIGHE)} label={label} />
      {altre.length > 0 ? (
        <details className={base.detailTable}>
          <summary>
            {resto} ({integer(altre.length)})
          </summary>
          <Tabella cols={cols} rows={altre} label={`${label}, posizioni successive`} />
        </details>
      ) : null}
    </>
  );
}

const num = (label: string, ind: string): Col => ({ label, num: true, render: (it) => cell(it.v[ind]) });
const impresa = (label = "Impresa"): Col => ({ label, render: (it) => <OperatoreLink nome={it.categoria} /> });
const stazione: Col = { label: "Stazione appaltante", render: (it) => it.categoria };
const impresaSotto: Col = { label: "Impresa", render: (it) => <OperatoreLink nome={it.sottocategoria} /> };
const periodoNota: Col = { label: "Periodo", render: (it) => (it.nota ?? "").replace(/^Affidamenti tra il (\d+) e il (\d+)\.$/, "$1-$2") };

/** Le prime voci di una tabella come barre: valore principale e testo già formattato. */
function barre(rows: Item[], ind: string, label: (it: Item) => string, n = 10): Barra[] {
  return rows.slice(0, n).map((it) => ({
    key: it.key,
    label: label(it),
    valore: it.v[ind]?.valore ?? 0,
    testo: cell(it.v[ind]),
  }));
}

function perAnno(get: (p: string) => Row | undefined, evidenza?: (p: string) => boolean): Barra[] {
  return ANNI.map((p) => ({ key: p, label: p, valore: get(p)?.valore ?? 0, testo: cell(get(p)), evidenza: evidenza?.(p) }));
}

function parti(s: string): string[] {
  return s.split(" | ");
}

function Fasce({ rows, sottocategoria, soglia, label }: { rows: Rows; sottocategoria: string; soglia: number; label: string }) {
  const fasce = filterIndicatori(rows, {
    fonteId: AFFIDAMENTI_FONTE,
    periodo: "2023-2025",
    dimensione: "diretti_vicino_soglia",
    indicatore: "affidamenti",
  })
    .filter((r) => r.sottocategoria === sottocategoria)
    .map((r) => ({ r, da: Number(r.categoria.split("-")[0].replace(/\./g, "")) }))
    .filter(({ da }) => da >= soglia - 10_000 && da < soglia + 10_000)
    .sort((a, b) => a.da - b.da);
  if (fasce.length === 0) return null;
  const max = Math.max(...fasce.map(({ r }) => r.valore ?? 0), 1);
  return (
    <ScrollRegion className="table-scroll" role="region" aria-label={label} tabIndex={0}>
      <table className={`table ${styles.binTable}`}>
        <thead>
          <tr>
            <th scope="col">Importo</th>
            <th scope="col" className="num">Affidamenti</th>
            <th scope="col">
              <span className="sr-only">Barra</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {fasce.map(({ r, da }) => (
            <tr key={r.categoria}>
              <th scope="row">{r.categoria}</th>
              <td className="num">{cell(r)}</td>
              <td className={styles.binCell} aria-hidden="true">
                <div className={styles.binTrack}>
                  <i
                    className={da === soglia - 1000 ? styles.binStrong : undefined}
                    style={{ width: `${(100 * (r.valore ?? 0)) / max}%` }}
                  />
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollRegion>
  );
}

export function AffidamentiSenzaGaraPanel({ rows }: { rows: Rows }) {
  const anno = (indicatore: string, periodo: string) =>
    findIndicatore(rows, { fonteId: AFFIDAMENTI_FONTE, indicatore, periodo, dimensione: "diretti_anno" });
  const imprese = items(rows, AFFIDAMENTI_FONTE, "diretti_impresa", "affidamenti", ["valore", "stazioni_distinte"]);
  if (imprese.length === 0) return null;
  const somma = (indicatore: string) => ANNI.reduce((acc, p) => acc + (anno(indicatore, p)?.valore ?? 0), 0);
  const fraz = (indicatore: string) =>
    findIndicatore(rows, {
      fonteId: AFFIDAMENTI_FONTE,
      indicatore,
      periodo: "2024-2025",
      dimensione: "diretti_frazionamento",
      categoria: "Tutte le stazioni",
    });
  const fasciaSf = (da: string) =>
    findIndicatore(rows, {
      fonteId: AFFIDAMENTI_FONTE,
      indicatore: "affidamenti",
      periodo: "2023-2025",
      dimensione: "diretti_vicino_soglia",
      categoria: da,
      sottocategoria: "Servizi e forniture",
    });
  const sotto = fasciaSf("139.000-139.999 €")?.valore ?? 0;
  const sopra = fasciaSf("140.000-140.999 €")?.valore ?? 0;

  const coppie = items(rows, AFFIDAMENTI_FONTE, "diretti_coppia", "affidamenti", ["anni_distinti", "valore"]);
  const negoziate = items(rows, AFFIDAMENTI_FONTE, "negoziata_coppia", "affidamenti", ["anni_distinti", "valore"]);
  const frazStazioni = items(rows, AFFIDAMENTI_FONTE, "diretti_frazionamento_stazione", "gruppi", ["affidamenti", "valore"]);
  const frazCoppie = items(rows, AFFIDAMENTI_FONTE, "diretti_frazionamento_coppia", "gruppi", ["affidamenti", "valore"]);
  const sopraStazioni = items(rows, AFFIDAMENTI_FONTE, "diretti_sopra_soglia_stazione", "affidamenti", ["valore"]);
  const sopraRecord = items(rows, AFFIDAMENTI_FONTE, "diretti_sopra_soglia_record", "importo");
  const motivi = items(rows, AFFIDAMENTI_FONTE, "diretti_sopra_soglia_motivo", "affidamenti", ["valore"]);
  const dubbi = items(rows, AFFIDAMENTI_FONTE, "diretti_importo_da_verificare", "importo");
  const piva = dubbi.filter((it) => (it.nota ?? "").includes("partita IVA")).length;
  const energia = items(rows, AFFIDAMENTI_FONTE, "diretti_impresa_energia", "affidamenti", ["valore", "stazioni_distinte"]);
  const sanita = items(rows, AFFIDAMENTI_FONTE, "diretti_impresa_sanita", "affidamenti", ["valore", "stazioni_distinte"]);

  const colImprese = [impresa(), num("Affidamenti", "affidamenti"), num("Valore", "valore"), num("Stazioni appaltanti", "stazioni_distinte")];
  const colCoppie = [stazione, impresaSotto, num("Affidamenti", "affidamenti"), num("Anni", "anni_distinti"), num("Valore", "valore"), periodoNota];
  const colRecord: Col[] = [
    { label: "CIG", render: (it) => it.categoria },
    { label: "Stazione appaltante", render: (it) => parti(it.sottocategoria)[0] },
    { label: "Impresa", render: (it) => parti(it.sottocategoria)[1] ?? "" },
    num("Importo dichiarato", "importo"),
    { label: "Note", render: (it) => it.nota },
  ];

  return (
    <section className={`panel ${base.subsetPanel}`} aria-labelledby="senza-gara-title">
      <div className={base.sectionHeading}>
        <div>
          <h2 id="senza-gara-title" className="panel-title">
            Affidamenti senza gara
          </h2>
          <p>
            Contratti assegnati dal 2019 al 2025 senza un confronto tra imprese: affidamenti diretti e procedure
            negoziate senza bando. La legge li ammette sotto una soglia di importo e in casi precisi. I dati
            mostrano dove si superano le soglie, dove gli importi si fermano appena sotto e quali imprese
            ricevono più affidamenti dalla stessa stazione appaltante.
          </p>
        </div>
        <span className="tag tag-neutral">ANAC BDNCP · CIG 2019-2025</span>
      </div>

      <div className={`stat-strip ${base.threeStats}`}>
        <div>
          <span className="stat-label">Affidamenti diretti da 40.000 euro</span>
          <span className="stat-value">{integer(somma("diretti_da_40000"))}</span>
          <span className="stat-note">dal 2019 al 2025</span>
        </div>
        <div>
          <span className="stat-label">Sopra soglia, senza eccezione indicata</span>
          <span className="stat-value">{integer(somma("sopra_soglia"))}</span>
          <span className="stat-note">su {integer(somma("oltre_soglia"))} affidamenti diretti oltre la soglia di legge</span>
        </div>
        <div>
          <span className="stat-label">Tra 139.000 e 139.999 euro</span>
          <span className="stat-value">{integer(sotto)}</span>
          <span className="stat-note">contro {integer(sopra)} nei mille euro sopra la soglia, 2023-2025</span>
        </div>
      </div>

      <div className={styles.chartGrid}>
        <BarList titolo="Affidamenti diretti da 40.000 euro, per anno" items={perAnno((p) => anno("diretti_da_40000", p))} compatto />
        <BarList
          titolo="Sopra soglia senza eccezione indicata, per anno"
          items={perAnno((p) => anno("sopra_soglia", p))}
          compatto
          nota="Il 2024 è più alto degli altri anni: metà di questi record ha una categoria CPV generica e va verificata sugli atti."
        />
      </div>

      <ScrollRegion className="table-scroll" role="region" aria-label="Affidamenti senza gara per anno" tabIndex={0}>
        <table className="table">
          <thead>
            <tr>
              <th scope="col">Anno</th>
              <th scope="col" className="num">Affidamenti diretti da 40.000 €</th>
              <th scope="col" className="num">Valore</th>
              <th scope="col" className="num">Negoziate senza bando da 40.000 €</th>
              <th scope="col" className="num">Oltre la soglia</th>
              <th scope="col" className="num">Senza eccezione indicata</th>
              <th scope="col" className="num">Importi da verificare</th>
            </tr>
          </thead>
          <tbody>
            {ANNI.map((p) => (
              <tr key={p}>
                <th scope="row">{p}</th>
                <td className="num">{cell(anno("diretti_da_40000", p))}</td>
                <td className="num">{cell(anno("valore_diretti_da_40000", p))}</td>
                <td className="num">{cell(anno("negoziate_senza_bando_da_40000", p))}</td>
                <td className="num">{cell(anno("oltre_soglia", p))}</td>
                <td className="num">{cell(anno("sopra_soglia", p))}</td>
                <td className="num">{cell(anno("importo_da_verificare", p))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
      <p className={base.note}>
        Fino al 2023 ANAC pubblica pochi affidamenti sotto i 40.000 euro, dal 2024 tutti: per confrontare gli anni la
        tabella parte da 40.000 euro. &quot;Oltre la soglia&quot; conta gli affidamenti diretti con un importo pari o
        superiore alla soglia in vigore quel mese: da giugno 2019 a settembre 2020, per servizi e forniture, la soglia
        europea, perché la legge 55/2019 ammetteva l&apos;affidamento diretto dopo una valutazione di preventivi e il
        primo testo del decreto-legge 76/2020 lo ammetteva fino allo stesso limite.
        &quot;Senza eccezione indicata&quot; toglie i casi in cui il record stesso indica un motivo: incarichi
        legali, settori con regole proprie, urgenze, rinnovi e adesioni a convenzioni, importo uguale alla soglia o
        oltre la soglia europea dei lavori. Il dato segnala dove verificare, non un&apos;irregolarità accertata.{" "}
        <Link href="/appalti/senza-gara" prefetch={false}>Dove sono questi contratti e che cosa c&apos;è scritto nel record</Link>.
      </p>

      <h3 className={styles.subTitle}>Importi appena sotto la soglia</h3>
      <p className={base.note}>
        Affidamenti diretti per fasce da 1.000 euro, da luglio 2023 al 2025. La soglia è 140.000 euro per servizi e
        forniture e 150.000 euro per i lavori. Se gli importi fossero distribuiti senza riguardo alla soglia, la
        fascia subito sotto non si staccherebbe dalle altre.
      </p>
      <Fasce rows={rows} sottocategoria="Servizi e forniture" soglia={140_000} label="Servizi e forniture, affidamenti diretti per fascia di importo" />
      <details className={base.detailTable}>
        <summary>Lavori, soglia di 150.000 euro</summary>
        <Fasce rows={rows} sottocategoria="Lavori" soglia={150_000} label="Lavori, affidamenti diretti per fascia di importo" />
      </details>

      <h3 className={styles.subTitle}>Chi riceve più affidamenti diretti</h3>
      <div className={styles.chartGrid}>
        <BarList titolo="Imprese, affidamenti diretti da 40.000 euro" items={barre(imprese, "affidamenti", (it) => it.categoria)} />
        <BarList
          titolo="Stessa stazione appaltante, stessa impresa"
          items={barre(coppie, "affidamenti", (it) => `${it.categoria} → ${it.sottocategoria}`)}
        />
      </div>
      <h3 className={styles.subTitle}>Le imprese con più affidamenti diretti</h3>
      <p className={base.note}>
        Affidamenti diretti da 40.000 euro, esclusi gli attuativi di accordi quadro e convenzioni. Energia e utenze,
        farmaci e dispositivi medici sono in tabelle a parte.
      </p>
      <Divisa cols={colImprese} rows={imprese} label="Imprese con più affidamenti diretti, 2019-2025" resto="Le altre imprese della classifica" />

      {coppie.length > 0 ? (
        <>
          <h3 className={styles.subTitle}>Stessa stazione appaltante, stessa impresa</h3>
          <p className={base.note}>
            Coppie con almeno 10 affidamenti diretti da 40.000 euro. La colonna &quot;Anni&quot; dice in quanti anni
            diversi la stazione ha scelto di nuovo la stessa impresa.
          </p>
          <Divisa cols={colCoppie} rows={coppie} label="Coppie stazione appaltante e impresa con più affidamenti diretti" resto="Le altre coppie" />
        </>
      ) : null}

      {frazStazioni.length > 0 ? (
        <>
          <h3 className={styles.subTitle}>Affidamenti divisi nello stesso mese</h3>
          <p className={base.note}>
            Nel 2024 e nel 2025 {integer(fraz("gruppi")?.valore ?? 0)} volte la stessa stazione ha affidato alla stessa
            impresa, nello stesso mese e nella stessa categoria, due o più contratti ciascuno sotto la soglia ma con
            un totale pari o superiore: {integer(fraz("affidamenti")?.valore ?? 0)} affidamenti per{" "}
            {cell(fraz("valore"))}. Dividere un contratto per restare sotto la soglia è vietato; contratti distinti
            nello stesso mese possono però avere ragioni proprie.
          </p>
          <div className={styles.chartGrid}>
            <BarList titolo="Stazioni appaltanti, casi di affidamenti divisi" items={barre(frazStazioni, "gruppi", (it) => it.categoria)} />
            {frazCoppie.length > 0 ? (
              <BarList
                titolo="Stazione e impresa, casi di affidamenti divisi"
                items={barre(frazCoppie, "gruppi", (it) => `${it.categoria} → ${it.sottocategoria}`)}
              />
            ) : null}
          </div>
          <Divisa
            cols={[stazione, num("Casi", "gruppi"), num("Affidamenti", "affidamenti"), num("Valore", "valore")]}
            rows={frazStazioni}
            label="Stazioni appaltanti con più affidamenti divisi nello stesso mese"
            resto="Le altre stazioni"
          />
          {frazCoppie.length > 0 ? (
            <details className={base.detailTable}>
              <summary>Le coppie stazione appaltante e impresa ({integer(frazCoppie.length)})</summary>
              <Tabella
                cols={[stazione, impresaSotto, num("Casi", "gruppi"), num("Affidamenti", "affidamenti"), num("Valore", "valore")]}
                rows={frazCoppie}
                label="Coppie con più affidamenti divisi nello stesso mese"
              />
            </details>
          ) : null}
        </>
      ) : null}

      {sopraStazioni.length > 0 ? (
        <>
          <h3 className={styles.subTitle}>Dove si supera più spesso la soglia</h3>
          <div className={styles.chartGrid}>
            <BarList
              titolo={`Affidamenti diretti oltre la soglia, per eccezione indicata nel record (${PERIODO})`}
              items={motivi.map((it) => ({
                key: it.key,
                label: it.categoria,
                valore: it.v.affidamenti?.valore ?? 0,
                testo: cell(it.v.affidamenti),
                evidenza: it.categoria === MOTIVO_NESSUNO,
              }))}
              nota="Ogni affidamento è contato una volta, nel primo motivo che si applica. I motivi sono ricavati da oggetto, CPV, modalità e stazione appaltante, non dagli atti."
            />
            <BarList titolo="Stazioni appaltanti, sopra soglia senza eccezione indicata" items={barre(sopraStazioni, "affidamenti", (it) => it.categoria)} />
          </div>
          <Divisa
            cols={[stazione, num("Sopra soglia senza eccezione", "affidamenti"), num("Valore", "valore")]}
            rows={sopraStazioni}
            label="Stazioni appaltanti con più affidamenti diretti sopra soglia senza eccezione indicata"
            resto="Le altre stazioni"
          />
          <details className={base.detailTable}>
            <summary>Oltre la soglia per eccezione indicata: affidamenti e valore ({integer(motivi.length)})</summary>
            <Tabella
              cols={[{ label: "Eccezione indicata nel record", render: (it) => it.categoria }, num("Affidamenti", "affidamenti"), num("Valore", "valore")]}
              rows={motivi}
              label="Affidamenti diretti oltre la soglia per eccezione indicata"
            />
          </details>
          {sopraRecord.length > 0 ? (
            <details className={base.detailTable}>
              <summary>
                I più grandi senza eccezione indicata, sotto la soglia europea dei lavori ({integer(sopraRecord.length)})
              </summary>
              <Tabella cols={colRecord} rows={sopraRecord} label="Affidamenti diretti sopra soglia più grandi" />
            </details>
          ) : null}
        </>
      ) : null}

      {dubbi.length > 0 ? (
        <details className={base.detailTable}>
          <summary>
            Importi da 100 milioni in su ({integer(dubbi.length)}, di cui {integer(piva)} uguali alla partita IVA
            dell&apos;impresa)
          </summary>
          <p className={base.note}>
            Affidamenti senza gara con un importo dichiarato da 100 milioni di euro in su. Alcuni sono contratti reali
            (trasporto ferroviario regionale, vaccini, farmaci), molti sono errori di compilazione: un kit di
            idroponica da 10,9 miliardi per una scuola, importi che ripetono la partita IVA dell&apos;impresa. Restano
            nei conteggi ma non entrano in somme, soglie e classifiche.
          </p>
          <Tabella cols={colRecord} rows={dubbi} label="Affidamenti senza gara con importo da 100 milioni in su" />
        </details>
      ) : null}

      {negoziate.length > 0 ? (
        <details className={base.detailTable}>
          <summary>Procedure negoziate senza bando: le coppie ({integer(negoziate.length)})</summary>
          <Tabella cols={colCoppie} rows={negoziate} label="Coppie con più procedure negoziate senza bando" />
        </details>
      ) : null}
      {energia.length > 0 ? (
        <details className={base.detailTable}>
          <summary>Energia e utenze ({integer(energia.length)} imprese)</summary>
          <Tabella cols={colImprese} rows={energia} label="Energia e utenze, affidamenti diretti" />
        </details>
      ) : null}
      {sanita.length > 0 ? (
        <details className={base.detailTable}>
          <summary>Farmaci e dispositivi medici ({integer(sanita.length)} imprese)</summary>
          <Tabella cols={colImprese} rows={sanita} label="Farmaci e dispositivi medici, affidamenti diretti" />
        </details>
      ) : null}

      <details className={base.detailTable}>
        <summary>Come sono calcolati questi numeri</summary>
        <ul className={base.note}>
          <li>
            Sono esclusi i contratti attuativi di accordi quadro e convenzioni (il confronto è avvenuto nella gara
            dell&apos;accordo), gli affidamenti in house, le adesioni e i CIG cancellati.
          </li>
          <li>
            Soglie dell&apos;affidamento diretto per servizi e forniture: 40.000 euro fino a maggio 2019, la soglia europea
            (221.000 euro nel 2019, 214.000 nel 2020) fino a settembre 2020, 75.000 fino a
            maggio 2021, 139.000 fino a giugno 2023, 140.000 da luglio 2023. Lavori: 150.000 euro. Nei mesi di
            passaggio vale la soglia più alta. I settori speciali hanno regole proprie e non sono controllati.
          </li>
          <li>
            L&apos;impresa è l&apos;aggiudicataria singola o la capogruppo. Le ditte individuali e i professionisti
            sono contati ma non nominati.
          </li>
          <li>Gli importi sono quelli dichiarati dalla stazione appaltante al momento della richiesta del CIG.</li>
        </ul>
      </details>
    </section>
  );
}

export function SubappaltiPanel({ rows }: { rows: Rows }) {
  const anno = (indicatore: string, periodo: string, dimensione = "sub_anno") =>
    findIndicatore(rows, { fonteId: SUBAPPALTI_FONTE, indicatore, periodo, dimensione });
  if (!anno("subappalti", "2024")) return null;
  const somma = (indicatore: string, dimensione = "sub_anno") =>
    ANNI.reduce((acc, p) => acc + (anno(indicatore, p, dimensione)?.valore ?? 0), 0);
  const fasce = filterIndicatori(rows, { fonteId: SUBAPPALTI_FONTE, dimensione: "sub_perdente_fasce", indicatore: "casi" });
  const casi = items(rows, SUBAPPALTI_FONTE, "sub_perdente_record", "concorrenti").sort(
    (a, b) => (a.v.concorrenti?.valore ?? 0) - (b.v.concorrenti?.valore ?? 0),
  );
  const coppie = items(rows, SUBAPPALTI_FONTE, "sub_coppia", "cig", ["stazioni_distinte"]);
  const imprese = items(rows, SUBAPPALTI_FONTE, "sub_impresa", "cig", ["vincitori_distinti"]);

  return (
    <section className={`panel ${base.subsetPanel}`} aria-labelledby="subappalti-title">
      <div className={base.sectionHeading}>
        <div>
          <h2 id="subappalti-title" className="panel-title">
            Subappalti: chi perde la gara e poi esegue il lavoro
          </h2>
          <p>
            Il subappalto è la parte di un contratto che il vincitore affida a un&apos;altra impresa. Incrociato con
            chi ha partecipato alla gara, mostra i casi in cui un concorrente sconfitto lavora poi per il vincitore:
            le linee guida dell&apos;OCSE contro la collusione negli appalti lo indicano tra i segnali da verificare,
            soprattutto nelle gare con poche offerte.
          </p>
        </div>
        <span className="tag tag-neutral">ANAC BDNCP · Subappalti 2019-2025</span>
      </div>

      <div className={`stat-strip ${base.threeStats}`}>
        <div>
          <span className="stat-label">Subappalti autorizzati</span>
          <span className="stat-value">{integer(somma("subappalti"))}</span>
          <span className="stat-note">dal 2019 al 2025</span>
        </div>
        <div>
          <span className="stat-label">Sconfitti, poi in subappalto</span>
          <span className="stat-value">{integer(somma("casi", "sub_perdente"))}</span>
          <span className="stat-note">quasi tutti nel 2024 e nel 2025, gli anni con i partecipanti completi</span>
        </div>
        <div>
          <span className="stat-label">Subappaltatore uguale al vincitore</span>
          <span className="stat-value">{integer(somma("stesso_aggiudicatario"))}</span>
          <span className="stat-note">CIG con un dato che non torna</span>
        </div>
      </div>

      <div className={styles.chartGrid}>
        <BarList
          titolo="Concorrente sconfitto poi subappaltatore, per anno"
          items={perAnno((p) => anno("casi", p, "sub_perdente"))}
          compatto
          nota="Dal 2024 l'elenco dei partecipanti è completo."
        />
        <BarList
          titolo="Gli stessi casi per numero di concorrenti in gara"
          items={fasce.map((f) => ({ key: f.categoria, label: f.categoria, valore: f.valore ?? 0, testo: cell(f), }))}
        />
      </div>

      <ScrollRegion className="table-scroll" role="region" aria-label="Subappalti per anno di autorizzazione" tabIndex={0}>
        <table className="table">
          <thead>
            <tr>
              <th scope="col">Anno</th>
              <th scope="col" className="num">Subappalti</th>
              <th scope="col" className="num">CIG</th>
              <th scope="col" className="num">Su affidamenti senza gara</th>
              <th scope="col" className="num">Concorrente sconfitto</th>
              <th scope="col" className="num">Subappaltatore uguale al vincitore</th>
            </tr>
          </thead>
          <tbody>
            {ANNI.map((p) => (
              <tr key={p}>
                <th scope="row">{p}</th>
                <td className="num">{cell(anno("subappalti", p))}</td>
                <td className="num">{cell(anno("cig", p))}</td>
                <td className="num">{cell(anno("cig_senza_gara", p))}</td>
                <td className="num">{cell(anno("casi", p, "sub_perdente"))}</td>
                <td className="num">{cell(anno("stesso_aggiudicatario", p))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
      <p className={base.note}>
        Anno di autorizzazione del subappalto. Prima del 2024 l&apos;elenco dei partecipanti riporta spesso solo il
        vincitore, per questo i casi di concorrenti sconfitti si concentrano negli ultimi due anni.
      </p>

      {casi.length > 0 ? (
        <>
          <h3 className={styles.subTitle}>Concorrenti sconfitti diventati subappaltatori</h3>
          <p className={base.note}>
            {fasce
              .map((f) => `${f.categoria.toLowerCase()}: ${integer(f.valore ?? 0)}`)
              .join(" · ")}
            . Prima le gare con meno offerte, dove il caso pesa di più.
          </p>
          <Divisa
            cols={[
              { label: "CIG", render: (it) => it.categoria },
              { label: "Stazione appaltante", render: (it) => parti(it.sottocategoria)[0] || "n.d." },
              { label: "Vincitore", render: (it) => parti(it.sottocategoria)[1] || "n.d." },
              { label: "Subappaltatore", render: (it) => parti(it.sottocategoria)[2] },
              num("Concorrenti", "concorrenti"),
              { label: "Note", render: (it) => it.nota },
            ]}
            rows={casi}
            label="Concorrenti sconfitti diventati subappaltatori del vincitore"
            resto="Gli altri casi"
          />
        </>
      ) : null}

      {coppie.length > 0 ? (
        <>
          <h3 className={styles.subTitle}>Lo stesso vincitore, lo stesso subappaltatore</h3>
          <p className={base.note}>Coppie con almeno 5 CIG in subappalto, presso una o più stazioni appaltanti.</p>
          <BarList titolo="CIG in subappalto, prime 10 coppie" items={barre(coppie, "cig", (it) => `${it.categoria} → ${it.sottocategoria}`)} />
          <Divisa
            cols={[impresa("Vincitore"), { label: "Subappaltatore", render: (it) => <OperatoreLink nome={it.sottocategoria} /> }, num("CIG", "cig"), num("Stazioni appaltanti", "stazioni_distinte")]}
            rows={coppie}
            label="Coppie vincitore e subappaltatore con più CIG"
            resto="Le altre coppie"
          />
        </>
      ) : null}

      {imprese.length > 0 ? (
        <details className={base.detailTable}>
          <summary>I subappaltatori con più CIG ({integer(imprese.length)})</summary>
          <Tabella
            cols={[impresa("Subappaltatore"), num("CIG", "cig"), num("Vincitori diversi", "vincitori_distinti")]}
            rows={imprese}
            label="Subappaltatori con più CIG"
          />
        </details>
      ) : null}

      <details className={base.detailTable}>
        <summary>Come sono calcolati questi numeri</summary>
        <ul className={base.note}>
          <li>
            Un concorrente sconfitto è un&apos;impresa che ha presentato un&apos;offerta propria nella stessa gara, da
            sola o come capogruppo, e non è tra gli aggiudicatari. I mandanti dei raggruppamenti restano fuori, perché
            i dati non dicono a quale raggruppamento appartengono. Contano solo le gare con un vincitore pubblicato.
          </li>
          <li>Il numero di concorrenti conta le offerte distinte: imprese singole, capogruppo e consorzi.</li>
          <li>
            Il dataset non riporta l&apos;importo del subappalto. Circa 22.000 subappalti senza data di autorizzazione
            restano fuori. Le ditte individuali e i professionisti sono contati ma non nominati.
          </li>
        </ul>
      </details>
    </section>
  );
}

/** Quattro numeri in apertura di pagina, ciascuno con il link alla sezione che lo spiega. */
export function InEvidenzaPanel({ rows }: { rows: Rows }) {
  const somma = (fonteId: string, dimensione: string, indicatore: string) =>
    ANNI.reduce((acc, periodo) => acc + (findIndicatore(rows, { fonteId, dimensione, indicatore, periodo })?.valore ?? 0), 0);
  const fascia = (categoria: string) =>
    findIndicatore(rows, {
      fonteId: AFFIDAMENTI_FONTE,
      indicatore: "affidamenti",
      periodo: "2023-2025",
      dimensione: "diretti_vicino_soglia",
      categoria,
      sottocategoria: "Servizi e forniture",
    })?.valore ?? 0;
  const voci = [
    { href: "#offerta-unica-title", n: somma(OFFERTA_UNICA_FONTE, "offerta_unica_anno", "gare_offerta_unica"), t: "gare vinte con una sola offerta, 2019-2025" },
    { href: "#senza-gara-title", n: somma(AFFIDAMENTI_FONTE, "diretti_anno", "sopra_soglia"), t: "affidamenti diretti sopra soglia senza un'eccezione indicata nel record" },
    {
      href: "#senza-gara-title",
      n: fascia("139.000-139.999 €"),
      t: `affidamenti tra 139.000 e 139.999 euro, contro ${integer(fascia("140.000-140.999 €"))} nei mille euro sopra la soglia`,
    },
    { href: "#subappalti-title", n: somma(SUBAPPALTI_FONTE, "sub_perdente", "casi"), t: "concorrenti sconfitti diventati subappaltatori del vincitore" },
  ].filter((v) => v.n > 0);
  if (voci.length === 0) return null;
  return (
    <section className="panel" aria-labelledby="in-evidenza-title">
      <h2 id="in-evidenza-title" className="panel-title">
        In evidenza: chi vince, senza gara e in subappalto
      </h2>
      <ul className={styles.evidenza}>
        {voci.map((v) => (
          <li key={v.t}>
            <a href={v.href}>
              <strong>{integer(v.n)}</strong>
              <span>{v.t}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
